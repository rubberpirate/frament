import { createAuth, createDb, loadEnv } from "@repo/core";
import { member, organization, user } from "@repo/core/schema";
import { and, eq } from "drizzle-orm";

// Demo-only credentials, documented in the README; never reuse outside local/dev.
const SEED_PASSWORD = "password1234";
const ORGS = [
  {
    name: "Orbitly",
    slug: "orbitly",
    members: [
      { email: "admin@orbitly.test", name: "Olivia Admin", role: "owner" },
      { email: "analyst@orbitly.test", name: "Andy Analyst", role: "analyst" },
    ],
  },
  {
    name: "Globex",
    slug: "globex",
    members: [{ email: "admin@globex.test", name: "Greta Admin", role: "owner" }],
  },
] as const;

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const auth = createAuth({ db, secret: env.BETTER_AUTH_SECRET, baseURL: env.APP_URL });

async function ensureUser(email: string, name: string): Promise<string> {
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (existing) return existing.id;
  const created = await auth.api.signUpEmail({ body: { email, password: SEED_PASSWORD, name } });
  return created.user.id;
}

for (const org of ORGS) {
  const [owner, ...rest] = org.members;
  const ownerId = await ensureUser(owner.email, owner.name);

  let [row] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.slug, org.slug));
  if (!row) {
    const created = await auth.api.createOrganization({
      body: { name: org.name, slug: org.slug, userId: ownerId },
    });
    if (!created) throw new Error(`Could not create org ${org.slug}`);
    row = { id: created.id };
  }

  for (const m of rest) {
    const userId = await ensureUser(m.email, m.name);
    const [isMember] = await db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.userId, userId), eq(member.organizationId, row.id)));
    if (!isMember) {
      await auth.api.addMember({ body: { userId, role: m.role, organizationId: row.id } });
    }
  }
  console.log(`✓ ${org.name}: ${org.members.map((m) => `${m.email} (${m.role})`).join(", ")}`);
}

console.log(`Seed done. Password for all users: ${SEED_PASSWORD}`);
await pool.end();
