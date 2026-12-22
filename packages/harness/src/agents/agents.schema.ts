import { organization } from "@repo/core/schema";
import { integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const VERSION_STATUSES = [
  "candidate",
  "evaluating",
  "eval_failed",
  "eval_passed",
  "approved",
  "published",
  "rolled_back",
] as const;
export type VersionStatus = (typeof VERSION_STATUSES)[number];

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/** An agent and its editable draft. Live traffic never reads the draft, only a frozen version. */
export const agent = pgTable(
  "agent",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    audience: text("audience", { enum: ["public", "internal"] }).notNull(),
    draftConfig: jsonb("draft_config").notNull(),
    /** Increments on every draft save; each save is kept in draft_revision. */
    draftRevision: integer("draft_revision").notNull().default(0),
    /** Eval cases written in the Studio. Null means "use agents/<datasetId>/evals.yaml". */
    draftEvalCases: jsonb("draft_eval_cases"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("agent_org_slug_idx").on(t.orgId, t.slug)],
);

/** Append-only history of draft saves, so every change can be inspected and an earlier draft restored. */
export const draftRevision = pgTable(
  "draft_revision",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    config: jsonb("config").notNull(),
    author: text("author").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("draft_revision_agent_idx").on(t.agentId, t.revision)],
);

/** Immutable snapshot of a config plus everything it resolved to (model id, tools, knowledge versions). */
export const agentVersion = pgTable(
  "agent_version",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    status: text("status", { enum: VERSION_STATUSES }).notNull().default("candidate"),
    config: jsonb("config").notNull(),
    resolved: jsonb("resolved").notNull(),
    configHash: text("config_hash").notNull(),
    harnessVersion: text("harness_version").notNull(),
    /** The eval cases frozen with this version, so later draft edits cannot change what it is judged on. */
    evalCases: jsonb("eval_cases"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("agent_version_number_idx").on(t.agentId, t.number)],
);

/** The pointer live traffic follows. Publishing and rollback swap it in one transaction. */
export const deployment = pgTable("deployment", {
  agentId: text("agent_id")
    .primaryKey()
    .references(() => agent.id, { onDelete: "cascade" }),
  orgId: text("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  activeVersionId: text("active_version_id")
    .notNull()
    .references(() => agentVersion.id),
  previousVersionId: text("previous_version_id").references(() => agentVersion.id),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
