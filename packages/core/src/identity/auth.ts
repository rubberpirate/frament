import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAccessControl } from "better-auth/plugins/access";
import { organization } from "better-auth/plugins/organization";
import { adminAc, defaultStatements, ownerAc } from "better-auth/plugins/organization/access";
import { asc, eq } from "drizzle-orm";
import type { Db } from "../data/db.ts";
import * as schema from "./auth.schema.ts";

// Better Auth only manages org/member admin rights; product permissions live in authorize().
const ac = createAccessControl(defaultStatements);
const roles = {
  owner: ac.newRole(ownerAc.statements),
  admin: ac.newRole(adminAc.statements),
  analyst: ac.newRole({}),
};

export const ORG_ROLES = ["owner", "admin", "analyst"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export function createAuth(opts: { db: Db; secret: string; baseURL: string }) {
  const { db } = opts;
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    plugins: [
      organization({ ac, roles, creatorRole: "owner" }),
      // Service identities: keys belong to an org, not a person; scopes live in permissions.scopes.
      apiKey({ references: "organization", apiKeyHeaders: "x-api-key" }),
    ],
    databaseHooks: {
      session: {
        create: {
          // New sessions start in the user's first org so every request has a tenant.
          before: async (session) => {
            const [first] = await db
              .select({ orgId: schema.member.organizationId })
              .from(schema.member)
              .where(eq(schema.member.userId, session.userId))
              .orderBy(asc(schema.member.createdAt))
              .limit(1);
            return { data: { ...session, activeOrganizationId: first?.orgId ?? null } };
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
