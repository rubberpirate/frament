import { afterAll, describe, expect, test } from "bun:test";
import { ContactForm, leadsRepo, Qualification } from "@repo/capabilities";
import { lead, leadEvent } from "@repo/capabilities/schema";
import { and, eq } from "drizzle-orm";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(2);
const [orgA = "", orgB = ""] = orgs.ids;
afterAll(() => orgs.cleanup());

const consent = { granted: true, at: new Date().toISOString(), textVersion: "v1" };
const save = (orgId: string, email: string, qualification: Record<string, unknown> = {}) =>
  leadsRepo(db, adminCtx(orgId)).upsert({
    contact: ContactForm.parse({ name: "Ana", email }),
    qualification: Qualification.parse(qualification),
    consent,
    sourceConversationId: null,
  });

describe("lead upsert", () => {
  test("the same email (any case) gives one lead, merged", async () => {
    const first = await save(orgA, "ana@acme.com", { industry: "fintech" });
    const second = await save(orgA, "ANA@acme.com", { timeline: "Q3" });
    expect(first.created).toBe(true);
    expect(second).toEqual({ leadId: first.leadId, created: false });

    const row = await leadsRepo(db, adminCtx(orgA)).get(first.leadId);
    expect(row).toMatchObject({ industry: "fintech", timeline: "Q3", businessProblem: null });
    const events = await db.select().from(leadEvent).where(eq(leadEvent.leadId, first.leadId));
    expect(events.map((e) => e.type).sort()).toEqual(["created", "merged"]);
  });

  test("concurrent saves of one email still produce one lead", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => save(orgA, "race@acme.com")));
    expect(new Set(results.map((r) => r.leadId)).size).toBe(1);
    const rows = await db
      .select()
      .from(lead)
      .where(and(eq(lead.orgId, orgA), eq(lead.email, "race@acme.com")));
    expect(rows).toHaveLength(1);
  });

  test("leads are per org: the same email in another org is a separate lead, invisible to the first", async () => {
    const a = await save(orgA, "shared@acme.com");
    const b = await save(orgB, "shared@acme.com");
    expect(b.leadId).not.toBe(a.leadId);
    expect(await leadsRepo(db, adminCtx(orgB)).get(a.leadId)).toBeNull();
  });
});
