import { and, eq } from "drizzle-orm";
import type { Db } from "../data/db.ts";
import type { RequestContext } from "../identity/authorize.ts";
import { decrypt, encrypt } from "./crypto.ts";
import { orgSecret } from "./secrets.schema.ts";

/**
 * Org-scoped: every query filters by the caller's org, so another org's secret is simply "not there".
 * Values are write-only from the API's point of view; `reveal` is for server-side use (e.g. a tool calling a CRM).
 */
export function secretsRepo(db: Db, ctx: RequestContext, key: CryptoKey) {
  const orgId = ctx.principal.orgId;
  return {
    async set(name: string, value: string): Promise<void> {
      const enc = await encrypt(value, key);
      await db
        .insert(orgSecret)
        .values({ orgId, name, ...enc })
        .onConflictDoUpdate({
          target: [orgSecret.orgId, orgSecret.name],
          set: { ...enc, updatedAt: new Date() },
        });
    },

    async listNames(): Promise<string[]> {
      const rows = await db
        .select({ name: orgSecret.name })
        .from(orgSecret)
        .where(eq(orgSecret.orgId, orgId));
      return rows.map((r) => r.name).sort();
    },

    async reveal(name: string): Promise<string | null> {
      const [row] = await db
        .select()
        .from(orgSecret)
        .where(and(eq(orgSecret.orgId, orgId), eq(orgSecret.name, name)));
      return row ? decrypt(row, key) : null;
    },
  };
}
