import { pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import { organization } from "../identity/auth.schema.ts";

// shortcut: single master key, no key_version column; add one when key rotation is needed.
export const orgSecret = pgTable(
  "org_secret",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [unique("org_secret_org_name").on(t.orgId, t.name)],
);
