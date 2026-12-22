import { agentsRepo } from "@repo/harness";
import Link from "next/link";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function AgentsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const agents = await agentsRepo(server.db, ctx).list();
  return (
    <>
      <h1>Agents</h1>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Slug</th>
            <th>Audience</th>
            <th>Live</th>
            <th>Draft revision</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((a) => (
            <tr key={a.id}>
              <td>
                <Link href={`/admin/releases?agentId=${a.id}`}>{a.name}</Link>
              </td>
              <td>{a.slug}</td>
              <td>{a.audience}</td>
              <td>{a.liveVersion ?? "—"}</td>
              <td>{a.draftRevision}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
