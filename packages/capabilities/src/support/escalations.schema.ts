import { organization } from "@repo/core/schema";
import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const ESCALATION_CATEGORIES = ["billing", "technical", "account", "sales", "other"] as const;

/** A request a human must follow up on. One open escalation per conversation and category. */
export const escalation = pgTable(
  "escalation",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id").notNull(),
    category: text("category", { enum: ESCALATION_CATEGORIES }).notNull(),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["open", "resolved"] })
      .notNull()
      .default("open"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("escalation_conversation_category_idx").on(t.conversationId, t.category)],
);
