import { ConsentRequest, recordConsent } from "@repo/capabilities";
import { authorize } from "@repo/core";
import { conversationsRepo } from "@repo/harness";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

const Body = z.object({ conversationId: z.uuid() }).and(ConsentRequest);

/** Consent for a playground conversation. Same card as live chat; leads stay sandboxed. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const { conversationId, ...request } = await parseBody(req, Body);
  const conversation = await conversationsRepo(server.db, ctx).get(conversationId);
  await recordConsent(server.db, ctx, { agentId: conversation.agentId, conversationId, request });
  return Response.json({ ok: true });
});
