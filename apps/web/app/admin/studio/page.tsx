import { can } from "@repo/core";
import { agentsRepo } from "@repo/harness";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { Studio } from "./studio";

export default async function StudioPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "studio" };
  if (!can(ctx, "agents:write")) {
    return (
      <>
        <p className="kicker">Agent Foundation · Studio</p>
        <h1>Studio</h1>
        <p>Only admins can design agents.</p>
      </>
    );
  }
  const agents = (await agentsRepo(server.db, ctx).list()).filter((a) => a.slug !== "studio-builder");
  return <Studio agents={agents.map((a) => ({ id: a.id, slug: a.slug, name: a.name }))} />;
}
