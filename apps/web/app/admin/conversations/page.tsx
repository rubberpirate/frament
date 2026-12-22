import { conversationsRepo } from "@repo/harness";
import Link from "next/link";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function ConversationsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const rows = await conversationsRepo(server.db, ctx).list();
  return (
    <>
      <h1>Conversations</h1>
      <table>
        <thead>
          <tr>
            <th>Updated</th>
            <th>Channel</th>
            <th>Intent</th>
            <th>Summary</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/admin/conversations/${c.id}`}>{c.updatedAt.toISOString()}</Link>
              </td>
              <td>{c.channel}</td>
              <td>{c.intent ?? "—"}</td>
              <td>{c.summary ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
