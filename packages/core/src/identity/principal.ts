import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../data/db.ts";
import { member } from "./auth.schema.ts";
import { type Auth, ORG_ROLES } from "./auth.ts";
import { type Principal, SERVICE_SCOPES } from "./authorize.ts";

const KeyPermissions = z.object({ scopes: z.array(z.enum(SERVICE_SCOPES)) });

/**
 * Turns request headers into a Principal: `x-api-key` → service, session cookie → user in their active org.
 * Returns null when nothing valid is presented; visitors are resolved by the public chat route.
 */
export async function resolvePrincipal(auth: Auth, db: Db, headers: Headers): Promise<Principal | null> {
  const key = headers.get("x-api-key");
  if (key) {
    const result = await auth.api.verifyApiKey({ body: { key } });
    if (!result.valid || !result.key) return null;
    // A key with malformed or unknown scopes gets no scopes rather than failing open.
    const perms = KeyPermissions.safeParse(result.key.permissions);
    return {
      kind: "service",
      apiKeyId: result.key.id,
      orgId: result.key.referenceId,
      scopes: perms.success ? perms.data.scopes : [],
    };
  }

  const session = await auth.api.getSession({ headers });
  const orgId = session?.session.activeOrganizationId;
  if (!session || !orgId) return null;

  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.userId, session.user.id), eq(member.organizationId, orgId)));
  const role = ORG_ROLES.find((r) => r === row?.role);
  return role ? { kind: "user", userId: session.user.id, orgId, role } : null;
}
