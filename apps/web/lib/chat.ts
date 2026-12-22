import { AppError, type RequestContext } from "@repo/core";
import { type Channel, findAgentBySlugs } from "@repo/harness";
import { cookies } from "next/headers";
import { requireContext } from "./api";
import { server } from "./server";

const VISITOR_COOKIE = "visitor_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Resolves who is chatting with which agent. Public agents get an anonymous visitor (cookie id) scoped to the
 * agent's org; internal agents require a signed-in member of that org. Unknown agents and foreign orgs are 404.
 */
export async function chatContext(req: Request, params: { org: string; agent: string }) {
  const target = await findAgentBySlugs(server.db, params.org, params.agent);
  if (!target) throw new AppError("NOT_FOUND", "Agent not found");

  let ctx: RequestContext;
  let channel: Channel;
  if (target.audience === "internal") {
    ctx = await requireContext(req);
    if (ctx.principal.orgId !== target.orgId) throw new AppError("NOT_FOUND", "Agent not found");
    channel = "internal";
  } else {
    const jar = await cookies();
    let visitorId = jar.get(VISITOR_COOKIE)?.value;
    if (!visitorId || !UUID.test(visitorId)) {
      visitorId = crypto.randomUUID();
      jar.set(VISITOR_COOKIE, visitorId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    ctx = { principal: { kind: "visitor", visitorId, orgId: target.orgId }, requestId: crypto.randomUUID() };
    channel = "public";
  }
  return { ctx, channel, agentId: target.agentId };
}
