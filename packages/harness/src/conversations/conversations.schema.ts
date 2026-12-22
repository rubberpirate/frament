import { organization } from "@repo/core/schema";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { agent, agentVersion } from "../agents/agents.schema.ts";

/**
 * One chat thread. `state` is structured data written by tools and the summarizer (intent, consent…);
 * its shape belongs to the capabilities, so the harness stores it as opaque JSON.
 */
export const conversation = pgTable(
  "conversation",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    // Null for playground conversations, which run an unfrozen draft.
    agentVersionId: text("agent_version_id").references(() => agentVersion.id),
    channel: text("channel").notNull(),
    visitorId: text("visitor_id"),
    userId: text("user_id"),
    state: jsonb("state").$type<Record<string, unknown>>().notNull().default({}),
    intent: text("intent"),
    summary: text("summary"),
    nextAction: text("next_action"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("conversation_org_updated_idx").on(t.orgId, t.updatedAt)],
);

/** Messages in AI SDK UI format. (conversation, ui_id) is unique, so a resent client message is rejected. */
export const message = pgTable(
  "message",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    uiId: text("ui_id").notNull(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    parts: jsonb("parts").$type<unknown[]>().notNull(),
    runId: text("run_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("message_conversation_ui_idx").on(t.conversationId, t.uiId)],
);
