import { organization } from "@repo/core/schema";
import { agentsRepo } from "@repo/harness";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function AgentsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const [org] = await server.db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, principal.orgId));
  const agents = await agentsRepo(server.db, ctx).list();
  return (
    <>
      <h1>Agents</h1>
      <p>Open an agent to test the draft, publish a version, or chat with the live one.</p>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Slug</th>
            <th>Audience</th>
            <th>Live</th>
            <th>Draft revision</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((a) => (
            <tr key={a.id}>
              <td>
                <Link href={`/admin/agents/${a.id}`}>{a.name}</Link>
              </td>
              <td>{a.slug}</td>
              <td>{a.audience}</td>
              <td>{a.liveVersion ?? "—"}</td>
              <td>{a.draftRevision}</td>
              <td>
                <Link href={`/admin/agents/${a.id}`}>Manage</Link>
                {a.liveVersion && org ? (
                  <>
                    {" · "}
                    <Link href={`/c/${org.slug}/${a.slug}`}>Open chat</Link>
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
