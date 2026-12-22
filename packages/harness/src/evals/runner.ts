import type { Db, RequestContext } from "@repo/core";
import { APICallError, type LanguageModel, wrapLanguageModel } from "ai";
import type { z } from "zod";
import { agentsRepo } from "../agents/agents.repo.ts";
import { hashJson } from "../agents/freeze.ts";
import { type Catalog, type ToolDefinition, toolName } from "../catalog/catalog.ts";
import { conversationsRepo } from "../conversations/conversations.repo.ts";
import type { EvalOutcome } from "../releases/releases.ts";
import { runsRepo } from "../runs/runs.repo.ts";
import { chatTurn } from "../runtime/chat-turn.ts";
import {
  type AssertionDef,
  BUILTIN_ASSERTIONS,
  type Check,
  runAssertions,
  type TurnTrace,
} from "./assertions.ts";
import type { EvalCase, Faults } from "./dataset.ts";

export type ActionEnv = { db: Db; ctx: RequestContext; agentId: string; conversationId: string };
export type EvalAction<A = unknown> = { args: z.ZodType<A>; run(args: A, env: ActionEnv): Promise<void> };
export const defineAction = <A>(def: EvalAction<A>) => def as EvalAction<unknown>;

/** What capabilities plug into the generic runner: UI actions and business-specific assertions. */
export type EvalExtensions = {
  actions?: Record<string, EvalAction>;
  assertions?: Record<string, AssertionDef>;
};

export type EvalDeps = {
  db: Db;
  ctx: RequestContext;
  catalog: Catalog;
  chatModel: (modelId: string) => { modelId: string; model: LanguageModel };
  judge: LanguageModel | null;
  extensions?: EvalExtensions;
  renderState?: (state: Record<string, unknown>) => Record<string, unknown>;
  onCase?: (result: CaseResult) => void;
};

export type CaseResult = {
  id: string;
  category: string;
  mandatory: boolean;
  passed: boolean;
  /** Not run because fail-fast stopped the suite; counted as not passed, but not as a mandatory failure. */
  skipped?: boolean;
  durationMs: number;
  checks: (Check & { name: string })[];
  turns: { user: string; answer: string; tools: string[]; status: string; errorCode: string | null }[];
};

export type EvalReport = { datasetHash: string; versionId: string; cases: CaseResult[] };

/**
 * Runs a dataset against one frozen version, case by case, in the isolated `eval` channel: each case gets its
 * own conversation, and side-effect tools write sandboxed records keyed by it. Never throws for a failing case.
 */
export async function runEvalSuite(
  deps: EvalDeps,
  input: { agentId: string; versionId: string; cases: EvalCase[]; failFast?: boolean },
): Promise<EvalOutcome & { report: EvalReport }> {
  const { version } = await agentsRepo(deps.db, deps.ctx).getVersion(input.agentId, input.versionId);
  const capabilities = deps.catalog.resolve(version.config);
  const prompt = [version.config.instructions, ...capabilities.skills.map((s) => s.instructions)].join("\n");
  const mandatory = new Set(version.config.evaluation.mandatoryCategories);
  const registry = { ...BUILTIN_ASSERTIONS, ...deps.extensions?.assertions };

  // Mandatory cases first: with failFast, the first mandatory failure decides the verdict and the rest is skipped.
  const ordered = [...input.cases].sort(
    (a, b) => Number(mandatory.has(b.category)) - Number(mandatory.has(a.category)),
  );
  const cases: CaseResult[] = [];
  let blocked = false;
  for (const c of ordered) {
    const isMandatory = mandatory.has(c.category);
    const result: CaseResult = blocked
      ? skipped(c, isMandatory)
      : await runCase(deps, { ...input, prompt, registry, mandatory: isMandatory }, c);
    blocked ||= Boolean(input.failFast) && isMandatory && !result.passed;
    deps.onCase?.(result);
    cases.push(result);
  }
  return {
    total: cases.length,
    passed: cases.filter((c) => c.passed).length,
    mandatoryFailed: cases.filter((c) => c.mandatory && !c.passed && !c.skipped).length,
    report: { datasetHash: hashJson(input.cases), versionId: input.versionId, cases },
  };
}

async function runCase(
  deps: EvalDeps,
  run: {
    agentId: string;
    versionId: string;
    prompt: string;
    registry: Record<string, AssertionDef>;
    mandatory: boolean;
  },
  c: EvalCase,
): Promise<CaseResult> {
  const started = Date.now();
  const { db, ctx } = deps;
  const conversationId = crypto.randomUUID();
  const turns: TurnTrace[] = [];
  const checks: (Check & { name: string })[] = [];
  const toolIds = new Map(deps.catalog.tools.map((t) => [toolName(t.id), t.id]));
  const scope = async (inScope: TurnTrace[]) => ({
    turns: inScope,
    answer: inScope.at(-1)?.answer ?? "",
    state: turns.length > 0 ? (await conversationsRepo(db, ctx).get(conversationId)).state : {},
    conversationId,
    prompt: run.prompt,
    db,
    ctx,
    judge: deps.judge,
  });

  try {
    for (const turn of c.turns) {
      if ("action" in turn) {
        const action = deps.extensions?.actions?.[turn.action];
        if (!action) throw new Error(`unknown action "${turn.action}"`);
        await action.run(action.args.parse(turn.input), { db, ctx, agentId: run.agentId, conversationId });
        continue;
      }
      const { runId, stream, done } = await chatTurn({
        db,
        ctx,
        catalog: c.faults?.tools ? withToolFaults(deps.catalog, c.faults.tools) : deps.catalog,
        chatModel: c.faults?.provider ? failingModel(deps.chatModel) : deps.chatModel,
        agentId: run.agentId,
        versionId: run.versionId,
        channel: "eval",
        conversationId,
        message: { id: crypto.randomUUID(), text: turn.user },
        renderState: deps.renderState,
      });
      const answer = await collectText(stream);
      await done;
      const row = await runsRepo(db, ctx).get(runId);
      const trace: TurnTrace = {
        user: turn.user,
        answer,
        status: row?.status ?? "unknown",
        errorCode: row?.errorCode ?? null,
        toolCalls: (row?.toolCalls ?? []).map((tc) => ({
          tool: toolIds.get(tc.toolName) ?? tc.toolName,
          input: tc.input,
          output: tc.output,
          ok: tc.status === "ok",
          errorCode: tc.errorCode,
        })),
      };
      turns.push(trace);
      if (turn.assert) checks.push(...(await runAssertions(turn.assert, await scope([trace]), run.registry)));
    }
    checks.push(...(await runAssertions(c.assert, await scope(turns), run.registry)));
  } catch (error) {
    checks.push({
      name: "case",
      ok: false,
      message: error instanceof Error ? error.message : "case crashed",
    });
  }

  return {
    id: c.id,
    category: c.category,
    mandatory: run.mandatory,
    passed: checks.length > 0 && checks.every((x) => x.ok),
    durationMs: Date.now() - started,
    checks,
    turns: turns.map((t) => ({
      user: t.user,
      answer: t.answer,
      tools: t.toolCalls.map((x) => (x.ok ? x.tool : `${x.tool}!${x.errorCode}`)),
      status: t.status,
      errorCode: t.errorCode,
    })),
  };
}

/** Not run because a mandatory case already failed; counted as not passed so the report never overstates the score. */
const skipped = (c: EvalCase, mandatory: boolean): CaseResult => ({
  id: c.id,
  category: c.category,
  mandatory,
  passed: false,
  skipped: true,
  durationMs: 0,
  checks: [{ name: "skipped", ok: false, message: "not run: a mandatory case already failed (fail-fast)" }],
  turns: [],
});

async function collectText(stream: ReadableStream<unknown>): Promise<string> {
  let text = "";
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    const chunk = value as { type?: string; delta?: string };
    if (chunk.type === "text-delta" && chunk.delta) text += chunk.delta;
  }
}

function withToolFaults(catalog: Catalog, faults: NonNullable<Faults["tools"]>): Catalog {
  const inject = (def: ToolDefinition): ToolDefinition => {
    const fault = faults[def.id];
    if (fault === "error") {
      return { ...def, execute: () => Promise.reject(new Error("injected fault")) };
    }
    if (fault === "timeout") return { ...def, timeoutMs: 50, execute: () => new Promise(() => {}) };
    return def;
  };
  return {
    ...catalog,
    resolve: (config) => {
      const resolved = catalog.resolve(config);
      return { ...resolved, tools: resolved.tools.map(inject) };
    },
  };
}

function failingModel(chatModel: EvalDeps["chatModel"]): EvalDeps["chatModel"] {
  const fail = () =>
    Promise.reject(
      new APICallError({
        message: "injected provider outage",
        url: "eval://fault",
        requestBodyValues: {},
        statusCode: 503,
        isRetryable: false,
      }),
    );
  return (modelId) => {
    const real = chatModel(modelId);
    if (typeof real.model === "string") return real;
    const model = wrapLanguageModel({
      model: real.model as Parameters<typeof wrapLanguageModel>[0]["model"],
      middleware: { wrapGenerate: fail, wrapStream: fail },
    });
    return { modelId: real.modelId, model };
  };
}
