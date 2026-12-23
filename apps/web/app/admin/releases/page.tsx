import { can } from "@repo/core";
import { agentsRepo, releasesRepo } from "@repo/harness";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { PageHead } from "../page-head";
import { ReleaseActions } from "./actions";

export default async function ReleasesPage({
  searchParams,
}: {
  searchParams: Promise<{ agentId?: string }>;
}) {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const { agentId } = await searchParams;
  const agents = await agentsRepo(server.db, ctx).list();
  const selected = agentId ?? agents[0]?.id;
  const versions = selected ? await agentsRepo(server.db, ctx).versions(selected) : [];
  const releases = releasesRepo(server.db, ctx);
  const rows = await Promise.all(
    versions.map(async (v) => ({ ...v, eval: await releases.latestEval(v.id) })),
  );

  return (
    <>
      <PageHead title="Releases" lede="Create a candidate, evaluate it, then approve and publish." />
      <ul className="pills">
        {agents.map((a) => (
          <li key={a.id}>
            <a href={`/admin/releases?agentId=${a.id}`} aria-current={selected === a.id ? "page" : undefined}>
              {a.name}
            </a>
          </li>
        ))}
      </ul>
      {selected && (
        <ReleaseActions
          agentId={selected}
          canWrite={can(ctx, "agents:write")}
          canManage={can(ctx, "releases:manage")}
          canEval={can(ctx, "evals:run")}
          versions={rows.map((v) => ({
            id: v.id,
            number: v.number,
            status: v.status,
            live: v.live,
            hash: v.configHash.slice(0, 12),
            evalStatus: v.eval?.status ?? null,
            passRate: v.eval?.passRate ?? null,
          }))}
        />
      )}
    </>
  );
}
