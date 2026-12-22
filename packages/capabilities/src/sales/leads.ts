import { authorize, type Db, type RequestContext } from "@repo/core";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { type Consent, lead, leadEvent } from "./leads.schema.ts";

const text = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

/** Contact details come only from the consent form the visitor filled in, never from model text. */
export const ContactForm = z.object({
  name: text(120),
  email: z
    .email()
    .max(254)
    .transform((e) => e.toLowerCase()),
  company: optional(160),
  designation: optional(120),
});
export type ContactForm = z.infer<typeof ContactForm>;

/** What the model may infer from the conversation. Every field defaults to null (unknown). */
export const Qualification = z.object({
  industry: optional(120).describe("Visitor's industry, only if they said it"),
  productInterest: z
    .array(text(60))
    .max(5)
    .nullish()
    .transform((v) => (v?.length ? v : null)),
  businessProblem: optional(500).describe("The problem they want to solve, in their words"),
  existingSystems: z
    .array(text(80))
    .max(10)
    .nullish()
    .transform((v) => (v?.length ? v : null)),
  timeline: optional(120),
  commercialIntent: z
    .enum(["low", "medium", "high"])
    .nullish()
    .transform((v) => v ?? null),
});
export type Qualification = z.infer<typeof Qualification>;

const MERGED_FIELDS = [
  "name",
  "company",
  "designation",
  "industry",
  "productInterest",
  "businessProblem",
  "existingSystems",
  "timeline",
  "commercialIntent",
] as const;

type LeadFields = Omit<ContactForm, "email"> & Qualification;

/**
 * Merge policy for a returning email: a new non-null value fills an unknown field; a conflicting value wins
 * (it is the latest thing the visitor said) and the old value is kept in `changes` for the lead history.
 */
export function mergeLead(existing: LeadFields, incoming: LeadFields) {
  const merged = { ...existing };
  const changes: { field: string; from: unknown; to: unknown }[] = [];
  for (const field of MERGED_FIELDS) {
    const next = incoming[field];
    const prev = existing[field];
    if (next === null || JSON.stringify(next) === JSON.stringify(prev)) continue;
    if (prev !== null) changes.push({ field, from: prev, to: next });
    Object.assign(merged, { [field]: next });
  }
  return { merged, changes };
}

/** Org-scoped leads. Writes are only reachable through the consent-checked sales tools. */
export function leadsRepo(db: Db, ctx: RequestContext) {
  const orgId = ctx.principal.orgId;

  return {
    /** Insert or merge on (org, email) inside one transaction; the row lock serialises concurrent saves. */
    async upsert(input: {
      contact: ContactForm;
      qualification: Qualification;
      consent: Consent;
      sourceConversationId: string | null;
      sandboxKey?: string;
    }): Promise<{ leadId: string; created: boolean }> {
      const sandboxKey = input.sandboxKey ?? "";
      const { email, ...contact } = input.contact;
      const fields: LeadFields = { ...contact, ...input.qualification };

      return db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(lead)
          .values({
            orgId,
            email,
            ...fields,
            consent: input.consent,
            sourceConversationId: input.sourceConversationId,
            sandboxKey,
          })
          .onConflictDoNothing()
          .returning({ id: lead.id });
        if (inserted) {
          await tx.insert(leadEvent).values({ orgId, leadId: inserted.id, type: "created" });
          return { leadId: inserted.id, created: true };
        }

        const [existing] = await tx
          .select()
          .from(lead)
          .where(and(eq(lead.orgId, orgId), eq(lead.sandboxKey, sandboxKey), eq(lead.email, email)))
          .for("update");
        if (!existing) throw new Error("lead conflict without existing row");
        const { merged, changes } = mergeLead(existing, fields);
        await tx
          .update(lead)
          .set({ ...merged, consent: input.consent, updatedAt: new Date() })
          .where(eq(lead.id, existing.id));
        await tx.insert(leadEvent).values({
          orgId,
          leadId: existing.id,
          type: "merged",
          data: { sourceConversationId: input.sourceConversationId, changes },
        });
        return { leadId: existing.id, created: false };
      });
    },

    async get(leadId: string) {
      const [row] = await db
        .select()
        .from(lead)
        .where(and(eq(lead.id, leadId), eq(lead.orgId, orgId)));
      return row ?? null;
    },

    /** Real leads only (sandbox eval/playground rows stay hidden). */
    async list() {
      authorize(ctx, "leads:read");
      return db
        .select()
        .from(lead)
        .where(and(eq(lead.orgId, orgId), eq(lead.sandboxKey, "")))
        .orderBy(desc(lead.updatedAt));
    },

    async setSummary(leadId: string, input: { summary: string; nextAction: string }) {
      await db
        .update(lead)
        .set({ ...input, updatedAt: new Date() })
        .where(and(eq(lead.id, leadId), eq(lead.orgId, orgId)));
    },
  };
}
