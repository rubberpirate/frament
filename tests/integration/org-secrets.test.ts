import { afterAll, beforeAll, expect, test } from "bun:test";
import { importMasterKey, secretsRepo } from "@repo/core";
import { orgSecret } from "@repo/core/schema";
import { eq } from "drizzle-orm";
import { adminCtx, createTestOrgs, db, env, pool } from "./helpers.ts";

let orgs: Awaited<ReturnType<typeof createTestOrgs>>;
let key: CryptoKey;

beforeAll(async () => {
  orgs = await createTestOrgs(2);
  key = await importMasterKey(env.SECRETS_MASTER_KEY);
});

afterAll(async () => {
  await orgs.cleanup();
  await pool.end();
});

test("each org only sees its own secrets, even with the same name", async () => {
  const [a, b] = orgs.ids as [string, string];
  const repoA = secretsRepo(db, adminCtx(a), key);
  const repoB = secretsRepo(db, adminCtx(b), key);

  await repoA.set("crm_token", "token-of-a");
  await repoB.set("crm_token", "token-of-b");
  await repoA.set("webhook_secret", "only-a");

  expect(await repoA.reveal("crm_token")).toBe("token-of-a");
  expect(await repoB.reveal("crm_token")).toBe("token-of-b");
  expect(await repoB.reveal("webhook_secret")).toBeNull();
  expect(await repoB.listNames()).toEqual(["crm_token"]);
});

test("set overwrites and the database only holds ciphertext", async () => {
  const [a] = orgs.ids as [string];
  const repo = secretsRepo(db, adminCtx(a), key);
  await repo.set("rotating", "v1");
  await repo.set("rotating", "v2");

  expect(await repo.reveal("rotating")).toBe("v2");
  const rows = await db.select().from(orgSecret).where(eq(orgSecret.orgId, a));
  expect(rows.filter((r) => r.name === "rotating")).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain("v2");
});
