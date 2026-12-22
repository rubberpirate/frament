import { authorize } from "@repo/core";
import { agentsRepo } from "@repo/harness";
import { requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

/** The current draft of one agent, for the Studio's config panel. */
export const GET = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const agentId = new URL(req.url).searchParams.get("agentId") ?? "";
  return Response.json(await agentsRepo(server.db, ctx).getDraft(agentId));
});
