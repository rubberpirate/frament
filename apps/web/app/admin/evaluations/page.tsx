import { releasesRepo } from "@repo/harness";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { PageHead } from "../page-head";

export default async function EvaluationsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const runs = await releasesRepo(server.db, ctx).listEvals();
  return (
    <>
      <PageHead title="Evaluations" lede="Release-gate results for frozen agent versions." />
      {runs.map((r) => (
        <section key={r.id} className="panel">
          <h2>
            v{r.version} · {r.status}
            {r.passRate !== null ? ` · ${(r.passRate * 100).toFixed(0)}%` : ""}
          </h2>
          <p>
            {r.passed ?? "—"}/{r.total ?? "—"} passed · mandatory failures: {r.mandatoryFailed ?? "—"}
          </p>
          <pre>{JSON.stringify(r.report, null, 2)}</pre>
        </section>
      ))}
    </>
  );
}
