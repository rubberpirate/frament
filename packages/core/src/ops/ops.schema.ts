import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** One row per process role. Readiness fails when the worker heartbeat goes stale. */
export const workerHeartbeat = pgTable("worker_heartbeat", {
  id: text("id").primaryKey(),
  beatAt: timestamp("beat_at").defaultNow().notNull(),
});
