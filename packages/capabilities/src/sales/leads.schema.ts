import { organization } from "@repo/core/schema";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export type Consent = { granted: boolean; at: string; textVersion: string };

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/** A sales lead. Every qualification field is nullable: null means "unknown", never a guess. */
export const lead = pgTable(
  "lead",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Stored lowercased, so the unique index is the duplicate check.
    email: text("email").notNull(),
    name: text("name").notNull(),
    company: text("company"),
    designation: text("designation"),
    industry: text("industry"),
    productInterest: jsonb("product_interest").$type<string[]>(),
    businessProblem: text("business_problem"),
    existingSystems: jsonb("existing_systems").$type<string[]>(),
    timeline: text("timeline"),
    commercialIntent: text("commercial_intent", { enum: ["low", "medium", "high"] }),
    consent: jsonb("consent").$type<Consent>().notNull(),
    summary: text("summary"),
    nextAction: text("next_action"),
    sourceConversationId: text("source_conversation_id"),
    // "" for real leads. Eval/playground runs use their conversation id, so test leads never merge into real ones.
    sandboxKey: text("sandbox_key").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("lead_org_email_idx").on(t.orgId, t.sandboxKey, t.email)],
);

/** History of a lead: creation, merges, and the old value whenever a field is overwritten. */
export const leadEvent = pgTable(
  "lead_event",
  {
    id: id(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["created", "merged"] }).notNull(),
    data: jsonb("data"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("lead_event_lead_idx").on(t.leadId)],
);
