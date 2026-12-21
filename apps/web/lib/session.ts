import { resolvePrincipal } from "@repo/core";
import { organization } from "@repo/core/schema";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server } from "./server";

/** For admin pages: the signed-in user, their org and role, or a redirect to sign-in. */
export async function getAdminSession() {
  const h = await headers();
  const principal = await resolvePrincipal(server.auth, server.db, h);
  const session = await server.auth.api.getSession({ headers: h });
  if (principal?.kind !== "user" || !session) redirect("/sign-in");

  const [org] = await server.db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, principal.orgId));
  return { principal, user: session.user, orgName: org?.name ?? principal.orgId };
}
