import { sql } from "drizzle-orm";
import journal from "../../drizzle/meta/_journal.json";
import type { Db } from "../data/db.ts";
import { workerHeartbeat } from "./ops.schema.ts";

export const MIGRATION_COUNT = journal.entries.length;

const WORKER_ID = "worker";
const WORKER_STALE_MS = 90_000;

export async function beatWorker(db: Db): Promise<void> {
  await db
    .insert(workerHeartbeat)
    .values({ id: WORKER_ID, beatAt: new Date() })
    .onConflictDoUpdate({ target: workerHeartbeat.id, set: { beatAt: new Date() } });
}

export type ReadyReport = {
  status: "ok" | "degraded";
  db: boolean;
  migrations: boolean;
  providerKey: boolean;
  worker: boolean;
};

/** Ready means the process can serve traffic: DB, migrations, a model key, and a live worker. */
export async function checkReady(
  db: Db,
  input: { expectedMigrations: number; providerKey: boolean; now?: number },
): Promise<ReadyReport> {
  const report: ReadyReport = {
    status: "degraded",
    db: false,
    migrations: false,
    providerKey: input.providerKey,
    worker: false,
  };
  try {
    await db.execute(sql`select 1`);
    report.db = true;
    const applied = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
    );
    report.migrations = Number(applied.rows[0]?.n ?? 0) >= input.expectedMigrations;
    const [beat] = await db.select().from(workerHeartbeat).where(sql`${workerHeartbeat.id} = ${WORKER_ID}`);
    const age = beat ? (input.now ?? Date.now()) - beat.beatAt.getTime() : Number.POSITIVE_INFINITY;
    report.worker = age <= WORKER_STALE_MS;
  } catch {
    // Leave the failed checks false; readiness must not throw.
  }
  report.status = report.db && report.migrations && report.providerKey && report.worker ? "ok" : "degraded";
  return report;
}
