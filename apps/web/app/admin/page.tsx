import { can } from "@repo/core";
import { getAdminSession } from "@/lib/session";

export default async function AdminHome() {
  const { principal, orgName } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  return (
    <>
      <h1>Overview</h1>
      <p>
        You are signed in to <strong>{orgName}</strong> as <strong>{principal.role}</strong>.
      </p>
      <p>
        Organization id: <code>{principal.orgId}</code>
      </p>
      <p>{can(ctx, "org:manage") ? "You can manage this organization." : "You have read-only access."}</p>
    </>
  );
}
