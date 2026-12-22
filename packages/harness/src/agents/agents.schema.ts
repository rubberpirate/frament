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
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("agent_org_slug_idx").on(t.orgId, t.slug)],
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
