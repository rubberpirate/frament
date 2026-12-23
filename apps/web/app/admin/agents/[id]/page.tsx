import { CONSENT_TEXT } from "@repo/capabilities";
import { can, createFsBlobStore, knowledgeRepo } from "@repo/core";
import { organization } from "@repo/core/schema";
import { agentsRepo, releasesRepo } from "@repo/harness";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { ReleaseActions } from "../../releases/actions";
import { AgentManage } from "./manage";

export default async function AgentManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const { id } = await params;
  const agents = agentsRepo(server.db, ctx);
  const listed = (await agents.list()).find((a) => a.id === id);
  if (!listed) notFound();

  const [org] = await server.db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, principal.orgId));
  const versions = await agents.versions(id);
  const releases = releasesRepo(server.db, ctx);
  const versionRows = await Promise.all(
    versions.map(async (v) => {
      const latest = await releases.latestEval(v.id);
      return {
        id: v.id,
        number: v.number,
        status: v.status,
        live: v.live,
        hash: v.configHash.slice(0, 12),
        evalStatus: latest?.status ?? null,
        passRate: latest?.passRate ?? null,
      };
    }),
  );
  const chatHref = listed.liveVersion && org ? `/c/${org.slug}/${listed.slug}` : null;
  const canWrite = can(ctx, "agents:write");
  const draft = canWrite ? await agents.getDraft(id).catch(() => null) : null;
  const collections = canWrite
    ? await knowledgeRepo(
        { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
        ctx,
      ).listCollections()
    : [];

  return (
    <>
      <p>
        <Link href="/admin/agents">Agents</Link>
      </p>
      <h1>{listed.name}</h1>
      <p className="lede">
        {listed.slug} · {listed.audience}
        {listed.liveVersion ? ` · live v${listed.liveVersion}` : " · not published"}
        {` · draft revision ${listed.draftRevision}`}
      </p>
      <p>
        {chatHref ? (
          <Link href={chatHref}>Open live chat</Link>
        ) : (
          "This agent has no live version yet. Publish one below to open chat."
        )}
        {canWrite && listed.slug !== "studio-builder" ? (
          <>
            {" · "}
            <Link href="/admin/studio">Edit in Studio</Link>
          </>
        ) : null}
      </p>
      {canWrite && draft ? (
        <AgentManage
          agentId={draft.id}
          name={listed.name}
          consentText={CONSENT_TEXT}
          config={draft.config}
          evalCases={(await agents.evalCases(id)) ?? []}
          collections={collections.map((c) => ({ slug: c.slug, name: c.name }))}
        />
      ) : (
        <p>Analysts can run evaluations and open live chat. Draft edits need an admin.</p>
      )}
      <h2>Release</h2>
      <ReleaseActions
        agentId={id}
        canWrite={canWrite}
        canManage={can(ctx, "releases:manage")}
        canEval={can(ctx, "evals:run")}
        versions={versionRows}
      />
    </>
  );
}
