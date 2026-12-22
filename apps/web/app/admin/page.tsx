import { leadsRepo } from "@repo/capabilities";
import { escalation } from "@repo/capabilities/schema";
import { can } from "@repo/core";
import { agentsRepo, conversationsRepo, releasesRepo, runsRepo } from "@repo/harness";
import { count, eq } from "drizzle-orm";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function AdminHome() {
  const { principal, orgName } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const metrics = can(ctx, "metrics:read") ? await runsRepo(server.db, ctx).overview() : null;
  const conversations = can(ctx, "conversations:read")
    ? (await conversationsRepo(server.db, ctx).list(1000)).length
    : 0;
  const leads = can(ctx, "leads:read") ? (await leadsRepo(server.db, ctx).list()).length : 0;
  const [esc] = can(ctx, "metrics:read")
    ? await server.db.select({ n: count() }).from(escalation).where(eq(escalation.orgId, principal.orgId))
    : [{ n: 0 }];
  const agents = await agentsRepo(server.db, ctx).list();
  const evals = can(ctx, "evals:read") ? await releasesRepo(server.db, ctx).listEvals(20) : [];
  const completed = evals.filter((e) => e.status === "completed" && e.passRate !== null);
  const avgPass =
    completed.length === 0
      ? null
      : completed.reduce((sum, e) => sum + (e.passRate ?? 0), 0) / completed.length;

  return (
    <>
      <h1>Overview</h1>
      <p>
        {orgName} · {principal.role}
      </p>
      <ul>
        <li>Agents: {agents.length}</li>
        <li>Conversations: {conversations}</li>
        <li>Leads: {leads}</li>
        <li>
          Escalation rate:{" "}
          {conversations === 0 ? "n/a" : `${(((esc?.n ?? 0) / conversations) * 100).toFixed(0)}%`}
        </li>
        {metrics && (
          <>
            <li>Runs: {metrics.runs}</li>
            <li>Failed runs: {metrics.failed}</li>
            <li>Tokens: {metrics.tokens}</li>
            <li>p50 latency: {metrics.p50 === null ? "n/a" : `${Math.round(Number(metrics.p50))} ms`}</li>
            <li>p95 latency: {metrics.p95 === null ? "n/a" : `${Math.round(Number(metrics.p95))} ms`}</li>
          </>
        )}
        <li>Recent eval pass rate: {avgPass === null ? "n/a" : `${(avgPass * 100).toFixed(0)}%`}</li>
      </ul>
    </>
  );
}
