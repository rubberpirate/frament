import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { beatWorker, checkReady, MIGRATION_COUNT } from "@repo/core";
import { interruptStaleRuns, runsRepo } from "@repo/harness";
import { sql } from "drizzle-orm";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

let orgId = "";
let cleanup: () => Promise<unknown>;

beforeAll(async () => {
  const orgs = await createTestOrgs(1);
  orgId = orgs.ids[0] ?? "";
  cleanup = orgs.cleanup;
});

afterAll(async () => {
  await cleanup();
});

describe("recovery and readiness", () => {
  test("marks a stale running turn interrupted", async () => {
    const runs = runsRepo(db, adminCtx(orgId));
    const runId = await runs.start({
      agentVersionId: null,
      conversationId: null,
      channel: "public",
      modelId: "test",
    });
    await db.execute(sql`update "run" set heartbeat_at = now() - interval '10 minutes' where id = ${runId}`);
    expect(await interruptStaleRuns(db, 60_000)).toBeGreaterThanOrEqual(1);
    const row = await runs.get(runId);
    expect(row?.status).toBe("interrupted");
    expect(row?.errorCode).toBe("INTERRUPTED");
  });

  test("readiness sees the database, migrations and a fresh worker heartbeat", async () => {
    await beatWorker(db);
    const report = await checkReady(db, { expectedMigrations: MIGRATION_COUNT, providerKey: true });
    expect(report.db).toBe(true);
    expect(report.migrations).toBe(true);
    expect(report.worker).toBe(true);
  });
});
