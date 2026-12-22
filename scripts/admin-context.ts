import type { Db, RequestContext } from "@repo/core";
import { member, organization, user } from "@repo/core/schema";
import { and, eq } from "drizzle-orm";

/** Acts as the seeded Orbitly admin, so CLI actions go through the same permission checks and audit as the UI. */
export async function orbitlyAdmin(db: Db, requestId: string): Promise<RequestContext> {
  const [owner] = await db
    .select({ orgId: organization.id, userId: user.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(organization.slug, "orbitly"), eq(user.email, "admin@orbitly.test")));
  if (!owner) throw new Error("Orbitly admin not found; run `bun run seed` first");
  return { principal: { kind: "user", userId: owner.userId, orgId: owner.orgId, role: "owner" }, requestId };
}
