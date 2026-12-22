import { organization } from "@repo/core/schema";
import { index, integer, jsonb, pgTable, real, text, timestamp } from "drizzle-orm/pg-core";
import { agent, agentVersion } from "../agents/agents.schema.ts";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

export const EVAL_RUN_STATUSES = ["running", "completed", "errored"] as const;

/** One evaluation of one frozen version. The publish gate reads the latest completed run. */
export const evalRun = pgTable(
  "eval_run",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentVersionId: text("agent_version_id")
      .notNull()
      .references(() => agentVersion.id, { onDelete: "cascade" }),
    status: text("status", { enum: EVAL_RUN_STATUSES }).notNull().default("running"),
    total: integer("total"),
    passed: integer("passed"),
    passRate: real("pass_rate"),
    mandatoryFailed: integer("mandatory_failed"),
    report: jsonb("report"),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    finishedAt: timestamp("finished_at"),
  },
  (t) => [index("eval_run_version_idx").on(t.agentVersionId, t.startedAt)],
);

export const RELEASE_ACTIONS = [
  "candidate_created",
  "eval_started",
  "eval_passed",
  "eval_failed",
  "approved",
  "published",
  "rolled_back",
] as const;
export type ReleaseAction = (typeof RELEASE_ACTIONS)[number];

/** Append-only audit trail of every lifecycle step and who took it. */
export const releaseEvent = pgTable(
  "release_event",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    versionId: text("version_id")
      .notNull()
      .references(() => agentVersion.id, { onDelete: "cascade" }),
    action: text("action", { enum: RELEASE_ACTIONS }).notNull(),
    actor: text("actor").notNull(),
    detail: jsonb("detail"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("release_event_agent_idx").on(t.agentId, t.createdAt)],
);
