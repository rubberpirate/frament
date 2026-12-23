import { leadsRepo } from "@repo/capabilities";
import { escalation } from "@repo/capabilities/schema";
import { can, checkReady, loadEnv, MIGRATION_COUNT } from "@repo/core";
import { agentsRepo, conversationsRepo, releasesRepo, runsRepo } from "@repo/harness";
import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

function seconds(ms: number | null) {
  if (ms === null) return "n/a";
  return `${(Number(ms) / 1000).toFixed(1)} s`;
}

export default async function AdminHome() {
  const { principal, orgName } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const env = loadEnv();
  const ready = can(ctx, "metrics:read")
    ? await checkReady(server.db, {
        expectedMigrations: MIGRATION_COUNT,
        providerKey: Boolean(env.GROQ_API_KEY || env.OPENROUTER_API_KEY || env.TOKENROUTER_API_KEY),
      })
    : null;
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
  const failRate =
    metrics && metrics.runs > 0 ? `${((metrics.failed / metrics.runs) * 100).toFixed(1)}%` : "n/a";

  return (
    <>
      <h1>Overview</h1>
      <p className="lede">
        {orgName} workspace is {ready ? (ready.status === "ok" ? "ready" : "degraded") : "open"}.
      </p>

      <section className="heroMetric">
        <div>
          <span className="sub">Recent eval pass rate</span>
          <strong>{avgPass === null ? "n/a" : `${(avgPass * 100).toFixed(0)}%`}</strong>
          <div className="bar" aria-hidden="true">
            <span style={{ width: `${Math.round((avgPass ?? 0) * 100)}%` }} />
          </div>
        </div>
        <div>
          <h2>Needs attention</h2>
          {metrics ? (
            <>
              <p>
                {metrics.failed} of {metrics.runs} runs failed ({failRate}).
              </p>
              <p>Slowest 5% of replies take {seconds(metrics.p95)} or more.</p>
            </>
          ) : (
            <p>Runtime metrics are not available for this role.</p>
          )}
          {can(ctx, "evals:read") && (
            <p>
              <Link className="btn" href="/admin/evaluations">
                Review evaluations
              </Link>
            </p>
          )}
        </div>
      </section>

      <h2>Activity</h2>
      <ul className="cards cards4">
        <li>
          <span>Agents</span>
          <strong>{agents.length}</strong>
        </li>
        <li>
          <span>Conversations</span>
          <strong>{conversations}</strong>
        </li>
        <li>
          <span>Leads</span>
          <strong>{leads}</strong>
        </li>
        <li>
          <span>Escalation rate</span>
          <strong>
            {conversations === 0 ? "n/a" : `${(((esc?.n ?? 0) / conversations) * 100).toFixed(0)}%`}
          </strong>
        </li>
      </ul>

      {metrics && (
        <>
          <h2>Runtime</h2>
          <ul className="cards cards5">
            <li>
              <span>Runs</span>
              <strong>{metrics.runs}</strong>
            </li>
            <li>
              <span>Failed runs</span>
              <strong>{metrics.failed}</strong>
            </li>
            <li>
              <span>Tokens</span>
              <strong>{metrics.tokens.toLocaleString("en-US")}</strong>
            </li>
            <li>
              <span>p50 latency</span>
              <strong>{seconds(metrics.p50)}</strong>
            </li>
            <li>
              <span>p95 latency</span>
              <strong>{seconds(metrics.p95)}</strong>
            </li>
          </ul>
        </>
      )}
    </>
  );
}
