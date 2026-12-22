import { stateForPrompt } from "@repo/capabilities";
import { AppError, flushTelemetry } from "@repo/core";
import { chatTurn, conversationsRepo } from "@repo/harness";
import { createUIMessageStreamResponse } from "ai";
import { after } from "next/server";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { chatContext, limitChat } from "@/lib/chat";
import { server } from "@/lib/server";

type Params = { params: Promise<{ org: string; agent: string }> };

const ChatBody = z.object({
  conversationId: z.uuid(),
  message: z.object({ id: z.string().min(1).max(100), text: z.string().trim().min(1).max(8000) }),
});

/** One chat turn against the agent's published version, streamed as AI SDK UI message chunks. */
export const POST = route(async (req, { params }: Params) => {
  const { ctx, channel, agentId } = await chatContext(req, await params);
  limitChat(req, ctx);
  const body = await parseBody(req, ChatBody);
  const { stream } = await chatTurn({
    db: server.db,
    ctx,
    catalog: server.catalog,
    chatModel: server.models.chat,
    agentId,
    channel,
    conversationId: body.conversationId,
    message: body.message,
    renderState: stateForPrompt,
    onSettled: ({ conversationId }) =>
      server.jobs.summarize.send(
        { orgId: ctx.principal.orgId, conversationId },
        { singletonKey: conversationId },
      ),
  });
  after(() => flushTelemetry());
  return createUIMessageStreamResponse({ stream });
});

/** The caller's own conversation history, so a reload can continue where it left off. */
export const GET = route(async (req, { params }: Params) => {
  const { ctx, agentId } = await chatContext(req, await params);
  const conversationId = new URL(req.url).searchParams.get("conversationId") ?? "";
  if (!z.uuid().safeParse(conversationId).success)
    throw new AppError("VALIDATION_FAILED", "Invalid conversationId");
  const conversations = conversationsRepo(server.db, ctx);
  await conversations.getOwned(conversationId, agentId);
  return Response.json({ messages: await conversations.messages(conversationId) });
});
