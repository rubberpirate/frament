import { AppError, authorize, type Db, logger, type RequestContext, withTraceContext } from "@repo/core";
import {
  convertToModelMessages,
  isTextUIPart,
  type LanguageModel,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { agentsRepo } from "../agents/agents.repo.ts";
import { type FreezeDeps, freezeAgentConfig } from "../agents/freeze.ts";
import type { Catalog, Channel } from "../catalog/catalog.ts";
import { conversationsRepo } from "../conversations/conversations.repo.ts";
import type { RunStatus } from "../runs/runs.schema.ts";
import { runAgent } from "./run-agent.ts";

export type ChatTurnInput = {
  db: Db;
  ctx: RequestContext;
  catalog: Catalog;
  chatModel: (modelId: string) => { modelId: string; model: LanguageModel };
  agentId: string;
  /** A specific frozen version (evaluation). Omitted = the live version, as for all customer traffic. */
  versionId?: string;
  /**
   * Run the agent's current draft instead of a published version (Studio and playground). Drafts are never
   * what customer traffic reads, and the run is not tied to a version row.
   */
  draft?: boolean;
  freeze?: FreezeDeps;
  channel: Channel;
  conversationId: string;
  message: { id: string; text: string };
  /** What the model sees of the stored state; lets capabilities hide fields such as contact details. */
  renderState?: (state: Record<string, unknown>) => Record<string, unknown>;
  /** Called once the run is persisted, e.g. to enqueue post-turn jobs. Errors are logged, never surfaced. */
  onSettled?: (turn: { runId: string; conversationId: string; status: RunStatus }) => Promise<unknown>;
};

/**
 * One chat request against the agent's live, frozen version. The user message is stored first and is the
 * idempotency point: resending the same message id is a CONFLICT and starts no second run. The stream is
 * consumed server-side, so the run and the assistant message are saved even if the client disconnects.
 */
async function loadDraft(agents: ReturnType<typeof agentsRepo>, input: ChatTurnInput) {
  if (!input.freeze) throw new AppError("CONFIG_INVALID", "Running a draft needs freeze dependencies");
  const draft = await agents.getDraft(input.agentId);
  const frozen = await freezeAgentConfig(draft.config, input.freeze);
  return {
    agent: {
      id: draft.id,
      orgId: input.ctx.principal.orgId,
      slug: draft.slug,
      name: draft.config.name,
      audience: draft.config.audience,
    },
    version: {
      id: null,
      number: 0,
      configHash: frozen.configHash,
      config: frozen.config,
      resolved: frozen.resolved,
    },
  };
}

export async function chatTurn(input: ChatTurnInput) {
  const { db, ctx, conversationId, message } = input;
  const agents = agentsRepo(db, ctx);
  const loaded = input.draft
    ? await loadDraft(agents, input)
    : input.versionId
      ? await agents.getVersion(input.agentId, input.versionId)
      : await agents.getActive(input.agentId);
  const { agent, version } = loaded;
  authorize(ctx, agent.audience === "public" ? "chat:public" : "chat:internal");
  if (message.text.length > version.config.policies.maxInputChars) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Message is too long (max ${version.config.policies.maxInputChars} characters)`,
    );
  }

  const conversations = conversationsRepo(db, ctx);
  const conversation = await conversations.open({
    id: conversationId,
    agentId: agent.id,
    agentVersionId: version.id,
    channel: input.channel,
  });
  const history = (await conversations.messages(conversationId)) as UIMessage[];
  const last = history.at(-1);
  const lastText =
    last?.role === "user"
      ? last.parts
          .filter(isTextUIPart)
          .map((part) => part.text)
          .join("")
      : "";
  // A crash can leave the user message stored with no assistant reply. Retrying that text continues the turn.
  const retrying = last?.role === "user" && lastText === message.text;
  const userMessage: UIMessage = {
    id: retrying && last ? last.id : message.id,
    role: "user",
    parts: [{ type: "text", text: message.text }],
  };
  if (!retrying) {
    await conversations.addUserMessage(conversationId, { uiId: userMessage.id, parts: userMessage.parts });
  }
  const prior = retrying ? history.slice(0, -1) : history;

  return withTraceContext(
    {
      sessionId: conversationId,
      traceName: "chat-turn",
      metadata: {
        orgId: ctx.principal.orgId,
        agentId: agent.id,
        versionId: version.id ?? "draft",
        conversationId,
      },
    },
    async () => {
      const { runId, result, done } = await runAgent({
        db,
        ctx,
        model: input.chatModel(version.resolved.modelId),
        config: version.config,
        capabilities: input.catalog.resolve(version.config),
        channel: input.channel,
        agentId: agent.id,
        agentVersionId: version.id,
        conversationId,
        state: input.renderState ? input.renderState(conversation.state) : conversation.state,
        history: await convertToModelMessages(prior, { ignoreIncompleteToolCalls: true }),
        userText: message.text,
        knowledgeVersionIds: version.resolved.knowledgeVersionIds,
      });

      void result.consumeStream();
      void done
        .then((status) => input.onSettled?.({ runId, conversationId, status }))
        .catch((error: unknown) =>
          logger.error(
            { runId, err: error instanceof Error ? error.message : "unknown" },
            "post-turn work failed",
          ),
        );

      const stream = toUIMessageStream({
        stream: result.stream,
        originalMessages: [...prior, userMessage],
        generateMessageId: () => crypto.randomUUID(),
        onError: () => "The assistant could not finish this turn. Try again.",
        onEnd: async ({ responseMessage }) => {
          await conversations.addAssistantMessage(conversationId, {
            uiId: responseMessage.id,
            parts: responseMessage.parts,
            runId,
          });
        },
      });
      return { runId, stream, done };
    },
  );
}
