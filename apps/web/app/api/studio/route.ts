import { openStudioConversation } from "@repo/capabilities";
import { AppError, authorize } from "@repo/core";
import { organization } from "@repo/core/schema";
import { agentsRepo, chatTurn, conversationsRepo, findAgentBySlugs } from "@repo/harness";
import { createUIMessageStreamResponse } from "ai";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { limitChat } from "@/lib/chat";
import { freezeDeps } from "@/lib/freeze";
import { server } from "@/lib/server";

const Body = z.object({
  conversationId: z.uuid(),
  /** The agent being edited, or null to start a new one. */
  agentId: z.string().nullable().default(null),
  message: z.object({ id: z.string().min(1).max(100), text: z.string().trim().min(1).max(4000) }),
});

async function builder(ctx: Awaited<ReturnType<typeof requireContext>>) {
  const [org] = await server.db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, ctx.principal.orgId));
  const found = org ? await findAgentBySlugs(server.db, org.slug, "studio-builder") : null;
  if (!found) throw new AppError("NOT_FOUND", "Studio builder is not installed; run `bun run agents:seed`");
  return found.agentId;
}

/** One turn of the Studio conversation. The builder runs its own draft, like the playground does. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  limitChat(req, ctx);
  const body = await parseBody(req, Body);
  const builderAgentId = await builder(ctx);
  const conversations = conversationsRepo(server.db, ctx);
  const existing = await conversations.getOwned(body.conversationId, builderAgentId).catch(() => null);
  if (!existing) {
    await openStudioConversation(server.db, ctx, {
      conversationId: body.conversationId,
      builderAgentId,
      targetAgentId: body.agentId,
    });
  }
  const { stream } = await chatTurn({
    db: server.db,
    ctx,
    catalog: server.catalog,
    chatModel: server.models.chat,
    agentId: builderAgentId,
    draft: true,
    freeze: freezeDeps(ctx),
    channel: "playground",
    conversationId: body.conversationId,
    message: body.message,
  });
  return createUIMessageStreamResponse({ stream });
});

/** History plus the draft the conversation is editing, so the page can show the config after each turn. */
export const GET = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const url = new URL(req.url);
  const conversationId = url.searchParams.get("conversationId") ?? "";
  if (!z.uuid().safeParse(conversationId).success)
    throw new AppError("VALIDATION_FAILED", "Invalid conversationId");
  const builderAgentId = await builder(ctx);
  const conversations = conversationsRepo(server.db, ctx);
  const conversation = await conversations.getOwned(conversationId, builderAgentId).catch(() => null);
  if (!conversation) return Response.json({ messages: [], draft: null });
  const target = conversation.state.studioAgentId;
  const agents = agentsRepo(server.db, ctx);
  const draft = typeof target === "string" ? await agents.getDraft(target) : null;
  const extra =
    draft === null
      ? null
      : {
          evalCases: (await agents.evalCases(draft.id)) ?? [],
          live: await agents
            .getActive(draft.id)
            .then((a) => ({ number: a.version.number, config: a.version.config }))
            .catch(() => null),
          versions: await agents.versions(draft.id),
        };
  return Response.json({
    messages: await conversations.messages(conversationId),
    draft: draft && extra ? { ...draft, ...extra } : null,
  });
});
