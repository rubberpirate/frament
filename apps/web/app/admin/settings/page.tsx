import { apikey, member, user } from "@repo/core/schema";
import { eq } from "drizzle-orm";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { PageHead } from "../page-head";
import { SecretsPanel } from "./secrets-panel";

export default async function SettingsPage() {
  const { principal } = await getAdminSession();
  const members = await server.db
    .select({ email: user.email, name: user.name, role: member.role })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, principal.orgId));
  const keys = await server.db
    .select({ name: apikey.name, start: apikey.start, enabled: apikey.enabled })
    .from(apikey)
    .where(eq(apikey.referenceId, principal.orgId));

  return (
    <>
      <PageHead title="Settings" lede="Members, API keys, and organization secrets." />
      <h2>Members</h2>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.email}>
              <td>{m.name}</td>
              <td>{m.email}</td>
              <td>{m.role}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>API keys</h2>
      <p>Only the key prefix is shown. The secret is never displayed again.</p>
      <ul>
        {keys.length === 0 && <li>No API keys.</li>}
        {keys.map((k) => (
          <li key={`${k.name}-${k.start}`}>
            {k.name ?? "unnamed"} · {k.start ?? "—"} · {k.enabled ? "enabled" : "disabled"}
          </li>
        ))}
      </ul>
      <h2>Organization secrets</h2>
      <p>Values are encrypted and write-only: once saved, they're never shown again.</p>
      <SecretsPanel orgId={principal.orgId} />
    </>
  );
}
