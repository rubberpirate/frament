import {
  authorize,
  currentTraceId,
  type Db,
  flushTelemetry,
  logger,
  type RequestContext,
  withTraceContext,
} from "@repo/core";
import {
  APICallError,
  isStepCount,
  type LanguageModel,
  type ModelMessage,
  RetryError,
  streamText,
  wrapLanguageModel,
} from "ai";
import type { Channel, ResolvedCapabilities } from "../catalog/catalog.ts";
import type { AgentConfig } from "../config/agent-config.ts";
import { assembleContext } from "../context/assemble.ts";
import { type RunEnd, runsRepo } from "../runs/runs.repo.ts";
import type { RunStatus } from "../runs/runs.schema.ts";
import { buildToolSet, type ToolOutcome } from "../tools/guarded.ts";

export type RunAgentInput = {
  db: Db;
  ctx: RequestContext;
  model: { modelId: string; model: LanguageModel };
  config: AgentConfig;
  capabilities: ResolvedCapabilities;
  channel: Channel;
  agentId?: string | null;
  agentVersionId: string | null;
  conversationId: string | null;
  state: Record<string, unknown> | null;
  history: ModelMessage[];
  userText: string;
  /** Document versions frozen into the agent version; the only knowledge its tools can search. */
  knowledgeVersionIds: string[];
  abortSignal?: AbortSignal;
};

/**
 * Groq rejects `tool_choice: none` when gpt-oss still emits a tool call. The last step already
 * wants a text answer, so drop tools for that call and let the model write the reply.
 */
function textOnlyWhenToolsForbidden(model: LanguageModel): LanguageModel {
  if (typeof model === "string") return model;
  return wrapLanguageModel({
    model: model as Parameters<typeof wrapLanguageModel>[0]["model"],
    middleware: {
      specificationVersion: "v4",
      transformParams: async ({ params }) => {
        if (params.toolChoice?.type !== "none") return params;
        return { ...params, tools: undefined, toolChoice: { type: "auto" } };
      },
    },
  });
}

function principalId(ctx: RequestContext): string {
  const p = ctx.principal;
  if (p.kind === "user") return p.userId;
  if (p.kind === "visitor") return p.visitorId;
  return p.apiKeyId;
}

/**
 * Runs one agent turn with every limit enforced in code: step cap, tool budget, turn timeout and output
 * tokens. The run and each tool call are persisted from SDK callbacks; `done` settles once the run row has
 * its final status, so callers can stream `result` and still know when bookkeeping is finished.
 */
export async function runAgent(input: RunAgentInput) {
  const { db, ctx, config, channel } = input;
  authorize(ctx, config.audience === "public" ? "chat:public" : "chat:internal");

  const { system, messages } = assembleContext({
    config,
    skills: input.capabilities.skills,
    state: input.state,
    history: input.history,
    userText: input.userText,
  });

  const runs = runsRepo(db, ctx);
  const startedAt = Date.now();
  const runId = await runs.start({
    agentVersionId: input.agentVersionId,
    conversationId: input.conversationId,
    channel,
    modelId: input.model.modelId,
  });

  const timeout = AbortSignal.timeout(config.policies.turnTimeoutMs);
  const abortSignal = input.abortSignal ? AbortSignal.any([timeout, input.abortSignal]) : timeout;
  const tools = buildToolSet(
    input.capabilities.tools,
    {
      ctx,
      runId,
      conversationId: input.conversationId,
      channel,
      abortSignal,
      knowledge: { documentVersionIds: input.knowledgeVersionIds, topK: config.knowledge.topK },
    },
    config.policies,
  );

  let stepCount = 0;
  let settle: { resolve: (s: RunStatus) => void; reject: (e: unknown) => void } | undefined;
  const done = new Promise<RunStatus>((resolve, reject) => {
    settle = { resolve, reject };
  });
  let finished = false;
  const captureTrace = async () => {
    const traceId = currentTraceId();
    if (traceId) await runs.setTraceId(runId, traceId);
  };
  const finish = async (end: RunEnd) => {
    if (finished) return;
    finished = true;
    await captureTrace();
    await runs.finish(runId, startedAt, end).then(() => settle?.resolve(end.status), settle?.reject);
    await flushTelemetry();
  };

  const runtimeContext = {
    orgId: ctx.principal.orgId,
    agentId: input.agentId ?? "",
    versionId: input.agentVersionId ?? "",
    conversationId: input.conversationId ?? "",
    runId,
  };

  const result = withTraceContext(
    {
      userId: principalId(ctx),
      sessionId: input.conversationId ?? runId,
      traceName: "agent-run",
      metadata: runtimeContext,
    },
    () =>
      streamText({
        model: textOnlyWhenToolsForbidden(input.model.model),
        system,
        messages,
        tools,
        temperature: config.model.temperature,
        maxOutputTokens: config.model.maxOutputTokens,
        stopWhen: isStepCount(config.policies.maxSteps),
        // The last allowed step has no tools, so a model that keeps searching still ends the turn with an answer.
        prepareStep: ({ stepNumber }) =>
          stepNumber > 0 && stepNumber >= config.policies.maxSteps - 1
            ? { toolChoice: "none" as const }
            : undefined,
        abortSignal,
        runtimeContext,
        telemetry: {
          functionId: "agent-run",
          includeRuntimeContext: {
            orgId: true,
            agentId: true,
            versionId: true,
            conversationId: true,
            runId: true,
          },
        },
        onStepEnd: async () => {
          stepCount += 1;
          await captureTrace();
          await runs.heartbeat(runId, stepCount);
        },
        onToolExecutionEnd: async ({ toolCall, toolOutput, toolExecutionMs }) => {
          const outcome: ToolOutcome =
            toolOutput.type === "tool-result"
              ? (toolOutput.output as ToolOutcome)
              : { ok: false, error: { code: "TOOL_FAILED", message: "Tool failed" } };
          await runs.recordToolCall(runId, {
            toolCallId: toolCall.toolCallId,
            toolName: toolCall.toolName,
            input: toolCall.input,
            output: outcome,
            status: outcome.ok ? "ok" : "error",
            errorCode: outcome.ok ? undefined : outcome.error.code,
            durationMs: Math.round(toolExecutionMs),
          });
        },
        onEnd: (event) =>
          finish({
            status: "succeeded",
            stepCount: event.steps.length,
            inputTokens: event.totalUsage.inputTokens,
            outputTokens: event.totalUsage.outputTokens,
            stoppedBy: event.stoppedBy,
          }),
        onError: ({ error }) => {
          // Name and message only: provider errors can carry request bodies, which contain user text.
          const summary =
            error instanceof Error ? `${error.name}: ${error.message.slice(0, 300)}` : "unknown error";
          logger.error({ runId, err: summary }, "run failed");
          return finish({
            status: "failed",
            stepCount,
            errorCode:
              APICallError.isInstance(error) || RetryError.isInstance(error)
                ? "PROVIDER_UNAVAILABLE"
                : "INTERNAL",
          });
        },
        onAbort: ({ steps }) =>
          finish({
            status: "aborted",
            stepCount: steps.length,
            errorCode: timeout.aborted ? "TIMEOUT" : "ABORTED",
          }),
      }),
  );

  await captureTrace();
  return { runId, result, done };
}
