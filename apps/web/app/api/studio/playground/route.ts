import { stateForPrompt } from "@repo/capabilities";
import { AppError, authorize, flushTelemetry } from "@repo/core";
import { agentsRepo, chatTurn, conversationsRepo } from "@repo/harness";
import { createUIMessageStreamResponse } from "ai";
import { after } from "next/server";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { limitChat } from "@/lib/chat";
import { freezeDeps } from "@/lib/freeze";
import { server } from "@/lib/server";

const Body = z.object({
  conversationId: z.uuid(),
  agentId: z.string().min(1),
  message: z.object({ id: z.string().min(1).max(100), text: z.string().trim().min(1).max(4000) }),
});

/** Chats with an agent's draft. Write tools run in the playground channel, so test leads never touch real ones. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  limitChat(req, ctx);
  const body = await parseBody(req, Body);
  await agentsRepo(server.db, ctx).getDraft(body.agentId);
  const { stream } = await chatTurn({
    db: server.db,
    ctx,
    catalog: server.catalog,
    chatModel: server.models.chat,
    agentId: body.agentId,
    draft: true,
    freeze: freezeDeps(ctx),
    channel: "playground",
    conversationId: body.conversationId,
    message: body.message,
    renderState: stateForPrompt,
  });
  after(() => flushTelemetry());
  return createUIMessageStreamResponse({ stream });
});

export const GET = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const url = new URL(req.url);
  const conversationId = url.searchParams.get("conversationId") ?? "";
  const agentId = url.searchParams.get("agentId") ?? "";
  if (!z.uuid().safeParse(conversationId).success)
    throw new AppError("VALIDATION_FAILED", "Invalid conversationId");
  await agentsRepo(server.db, ctx).getDraft(agentId);
  const conversation = await conversationsRepo(server.db, ctx)
    .getOwned(conversationId, agentId)
    .catch(() => null);
  return Response.json({
    messages: conversation ? await conversationsRepo(server.db, ctx).messages(conversationId) : [],
  });
});
