import { leadsRepo } from "@repo/capabilities";
import Link from "next/link";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function LeadsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const rows = await leadsRepo(server.db, ctx).list();
  return (
    <>
      <h1>Leads</h1>
      <p className="lede">Captured contacts and the next action for each one.</p>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Company</th>
            <th>Intent</th>
            <th>Next action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id}>
              <td>
                <Link href={`/admin/leads/${l.id}`}>{l.name}</Link>
              </td>
              <td>{l.email}</td>
              <td>{l.company ?? "—"}</td>
              <td>{l.commercialIntent ?? "—"}</td>
              <td>{l.nextAction ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
