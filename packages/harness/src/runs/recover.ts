import type { Db } from "@repo/core";
import { and, eq, lt } from "drizzle-orm";
import { run } from "./runs.schema.ts";

const DEFAULT_STALE_MS = 180_000;

/**
 * Marks abandoned in-flight turns as interrupted. This is process-wide recovery, not a tenant API:
 * a crashed web process cannot finish its own runs.
 */
export async function interruptStaleRuns(db: Db, staleAfterMs = DEFAULT_STALE_MS): Promise<number> {
  const cutoff = new Date(Date.now() - staleAfterMs);
  const updated = await db
    .update(run)
    .set({
      status: "interrupted",
      errorCode: "INTERRUPTED",
      endedAt: new Date(),
    })
    .where(and(eq(run.status, "running"), lt(run.heartbeatAt, cutoff)))
    .returning({ id: run.id });
  return updated.length;
}
