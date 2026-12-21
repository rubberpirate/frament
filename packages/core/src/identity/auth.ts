import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAccessControl } from "better-auth/plugins/access";
import { organization } from "better-auth/plugins/organization";
import { adminAc, defaultStatements, ownerAc } from "better-auth/plugins/organization/access";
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
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    database: drizzleAdapter(opts.db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    plugins: [organization({ ac, roles, creatorRole: "owner" })],
  });
}

export type Auth = ReturnType<typeof createAuth>;
