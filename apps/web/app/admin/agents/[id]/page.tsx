import { can } from "@repo/core";
import { agentsRepo } from "@repo/harness";
import Link from "next/link";
import { notFound } from "next/navigation";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { AgentEditor } from "./editor";

export default async function AgentConfigPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const { id } = await params;
  if (!can(ctx, "agents:write")) {
    return (
      <>
        <h1>Agent</h1>
        <p>Only admins can edit agent configuration.</p>
      </>
    );
  }
  const draft = await agentsRepo(server.db, ctx)
    .getDraft(id)
    .catch(() => null);
  if (!draft) notFound();
  return (
    <>
      <p>
        <Link href="/admin/agents">Agents</Link>
      </p>
      <h1>{draft.config.name}</h1>
      <p>
        {draft.slug} · revision {draft.revision}
      </p>
      <AgentEditor agentId={draft.id} config={draft.config} />
    </>
  );
}
