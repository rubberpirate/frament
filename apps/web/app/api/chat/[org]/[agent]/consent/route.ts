import { ConsentRequest, recordConsent } from "@repo/capabilities";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { chatContext } from "@/lib/chat";
import { server } from "@/lib/server";

type Params = { params: Promise<{ org: string; agent: string }> };

const Body = z.object({ conversationId: z.uuid() }).and(ConsentRequest);

/** The visitor's answer on the consent card. Contact details are validated here, before they are stored. */
export const POST = route(async (req, { params }: Params) => {
  const { ctx, agentId } = await chatContext(req, await params);
  const { conversationId, ...request } = await parseBody(req, Body);
  await recordConsent(server.db, ctx, { agentId, conversationId, request });
  return Response.json({ ok: true });
});
