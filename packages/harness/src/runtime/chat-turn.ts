import { AppError, authorize, type Db, type RequestContext } from "@repo/core";
import { convertToModelMessages, type LanguageModel, toUIMessageStream, type UIMessage } from "ai";
import { agentsRepo } from "../agents/agents.repo.ts";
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
  /** A specific frozen version (evaluation, playground). Omitted = the live version, as for all customer traffic. */
  versionId?: string;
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
export async function chatTurn(input: ChatTurnInput) {
  const { db, ctx, conversationId, message } = input;
  const agents = agentsRepo(db, ctx);
  const { agent, version } = input.versionId
    ? await agents.getVersion(input.agentId, input.versionId)
    : await agents.getActive(input.agentId);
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
  const userMessage: UIMessage = {
    id: message.id,
    role: "user",
    parts: [{ type: "text", text: message.text }],
  };
  await conversations.addUserMessage(conversationId, { uiId: userMessage.id, parts: userMessage.parts });

  const { runId, result, done } = await runAgent({
    db,
    ctx,
    model: input.chatModel(version.resolved.modelId),
    config: version.config,
    capabilities: input.catalog.resolve(version.config),
    channel: input.channel,
    agentVersionId: version.id,
    conversationId,
    state: input.renderState ? input.renderState(conversation.state) : conversation.state,
    history: await convertToModelMessages(history, { ignoreIncompleteToolCalls: true }),
    userText: message.text,
    knowledgeVersionIds: version.resolved.knowledgeVersionIds,
  });

  void result.consumeStream();
  void done
    .then((status) => input.onSettled?.({ runId, conversationId, status }))
    .catch((error: unknown) => console.error(`[chat] post-turn work failed for run ${runId}`, error));

  const stream = toUIMessageStream({
    stream: result.stream,
    originalMessages: [...history, userMessage],
    generateMessageId: () => crypto.randomUUID(),
    onEnd: async ({ responseMessage }) => {
      await conversations.addAssistantMessage(conversationId, {
        uiId: responseMessage.id,
        parts: responseMessage.parts,
        runId,
      });
    },
  });
  return { runId, stream, done };
}
