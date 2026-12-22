import { organization } from "@repo/core/schema";
import { index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const RUN_STATUSES = ["running", "succeeded", "failed", "aborted", "interrupted"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/** One agent turn. Drives admin metrics (latency, tokens, errors) and the stale-run sweeper (heartbeat). */
export const run = pgTable(
  "run",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // FKs added when agent versions (Phase 5) and conversations (Phase 4) exist.
    agentVersionId: text("agent_version_id"),
    conversationId: text("conversation_id"),
    channel: text("channel").notNull(),
    modelId: text("model_id").notNull(),
    status: text("status", { enum: RUN_STATUSES }).notNull().default("running"),
    stepCount: integer("step_count").notNull().default(0),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    latencyMs: integer("latency_ms"),
    stoppedBy: text("stopped_by"),
    errorCode: text("error_code"),
    traceId: text("trace_id"),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    heartbeatAt: timestamp("heartbeat_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at"),
  },
  (t) => [index("run_org_started_idx").on(t.orgId, t.startedAt)],
);

/** Audit row per tool execution. Input and output are PII-masked before insert. */
export const toolCall = pgTable(
  "tool_call",
  {
    id: id(),
    runId: text("run_id")
      .notNull()
      .references(() => run.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    toolCallId: text("tool_call_id").notNull(),
    toolName: text("tool_name").notNull(),
    input: jsonb("input"),
    output: jsonb("output"),
    status: text("status", { enum: ["ok", "error"] }).notNull(),
    errorCode: text("error_code"),
    durationMs: integer("duration_ms").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("tool_call_run_idx").on(t.runId)],
);
