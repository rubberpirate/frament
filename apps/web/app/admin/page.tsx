import { leadsRepo } from "@repo/capabilities";
import { escalation } from "@repo/capabilities/schema";
import { can, checkReady, loadEnv, MIGRATION_COUNT } from "@repo/core";
import { agentsRepo, conversationsRepo, releasesRepo, runsRepo } from "@repo/harness";
import { count, eq } from "drizzle-orm";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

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

  const cards = [
    { label: "Agents", value: String(agents.length) },
    { label: "Conversations", value: String(conversations) },
    { label: "Leads", value: String(leads) },
    {
      label: "Escalation rate",
      value: conversations === 0 ? "n/a" : `${(((esc?.n ?? 0) / conversations) * 100).toFixed(0)}%`,
    },
    ...(metrics
      ? [
          { label: "Runs", value: String(metrics.runs) },
          { label: "Failed runs", value: String(metrics.failed) },
          { label: "Tokens", value: String(metrics.tokens) },
          {
            label: "p50 latency",
            value: metrics.p50 === null ? "n/a" : `${Math.round(Number(metrics.p50))} ms`,
          },
          {
            label: "p95 latency",
            value: metrics.p95 === null ? "n/a" : `${Math.round(Number(metrics.p95))} ms`,
          },
        ]
      : []),
    { label: "Recent eval pass rate", value: avgPass === null ? "n/a" : `${(avgPass * 100).toFixed(0)}%` },
  ];

  return (
    <>
      <h1>Overview</h1>
      <p>
        {orgName} · {principal.role}
        {ready ? ` · ${ready.status === "ok" ? "ready" : "degraded"}` : ""}
      </p>
      <ul className="metrics">
        {cards.map((card) => (
          <li key={card.label}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}
