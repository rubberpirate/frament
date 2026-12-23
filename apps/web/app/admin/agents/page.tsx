import { organization } from "@repo/core/schema";
import { agentsRepo } from "@repo/harness";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { PageHead } from "../page-head";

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
      <PageHead title="Agents" lede="Test a draft, publish a version, or chat with the live one." />
      <table>
        <thead>
          <tr>
            <th>Agent</th>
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
                <span className="sub">{a.slug}</span>
              </td>
              <td>{a.audience === "public" ? "Public" : "Internal"}</td>
              <td>
                <span className="badge" data-tone={a.liveVersion ? "ok" : undefined}>
                  {a.liveVersion ? `v${a.liveVersion}` : "Not live"}
                </span>
              </td>
              <td className="num">r{a.draftRevision}</td>
              <td className="actions">
                <Link href={`/admin/agents/${a.id}`}>Manage</Link>
                {a.liveVersion && org ? (
                  <>
                    {"  "}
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
