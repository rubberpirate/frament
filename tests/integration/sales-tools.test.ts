import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ContactForm, consentPatch, salesTools, supportTools } from "@repo/capabilities";
import { escalation, lead } from "@repo/capabilities/schema";
import { isAppError, type RequestContext } from "@repo/core";
import {
  agentsRepo,
  conversationsRepo,
  createCatalog,
  freezeAgentConfig,
  type ToolContext,
} from "@repo/harness";
import { eq } from "drizzle-orm";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(1);
const orgId = orgs.ids[0] ?? "";
const ctx: RequestContext = { principal: { kind: "visitor", visitorId: "v1", orgId }, requestId: "t" };
const [requestConsent, saveLead] = salesTools(db);
const [escalate] = supportTools(db);
const code = (e: unknown) => (isAppError(e) ? e.code : e);

let agent = { agentId: "", agentVersionId: "" };
beforeAll(async () => {
  const repo = agentsRepo(db, adminCtx(orgId));
  const draft = { schemaVersion: 1, name: "SDR", audience: "public", instructions: "Help." };
  const agentId = await repo.saveDraft("sdr", draft);
  const frozen = await freezeAgentConfig(draft, {
    catalog: createCatalog({ tools: [], skills: [] }),
    resolveModelId: (id) => id,
    readyVersionIds: async () => [],
  });
  agent = { agentId, agentVersionId: (await repo.createVersion(agentId, frozen)).id };
});
afterAll(() => orgs.cleanup());

async function newConversation(): Promise<ToolContext> {
  const id = crypto.randomUUID();
  await conversationsRepo(db, ctx).open({ id, ...agent, channel: "public" });
  return {
    ctx,
    runId: "run",
    conversationId: id,
    channel: "public",
    abortSignal: new AbortController().signal,
    knowledge: { documentVersionIds: [], topK: 6 },
  };
}

describe("sales tools", () => {
  test("save_lead is refused until the visitor grants consent through the form", async () => {
    const tc = await newConversation();
    expect(code(await saveLead.execute({ industry: "fintech" }, tc).catch((e) => e))).toBe("FORBIDDEN");

    await conversationsRepo(db, ctx).patchState(tc.conversationId ?? "", consentPatch({ granted: false }));
    expect(code(await saveLead.execute({}, tc).catch((e) => e))).toBe("FORBIDDEN");
    expect(await db.select().from(lead).where(eq(lead.orgId, orgId))).toHaveLength(0);
  });

  test("after consent, the lead uses the form's contact details and leaves unknowns null", async () => {
    const tc = await newConversation();
    expect(await requestConsent.execute({ reason: "Book a demo" }, tc)).toMatchObject({
      status: "form_shown",
    });

    const contact = ContactForm.parse({ name: "Ana Diaz", email: "Ana@Acme.com", company: "Acme" });
    await conversationsRepo(db, ctx).patchState(
      tc.conversationId ?? "",
      consentPatch({ granted: true, contact }),
    );
    expect(await requestConsent.execute({ reason: "x" }, tc)).toEqual({ status: "already_granted" });

    const result = await saveLead.execute({ productInterest: ["Trace"], businessProblem: "slow APIs" }, tc);
    expect(result).toEqual({ saved: true, updatedExisting: false });
    const [row] = await db.select().from(lead).where(eq(lead.orgId, orgId));
    expect(row).toMatchObject({
      email: "ana@acme.com",
      name: "Ana Diaz",
      company: "Acme",
      productInterest: ["Trace"],
      industry: null,
      timeline: null,
    });
    const conversation = await conversationsRepo(db, ctx).get(tc.conversationId ?? "");
    expect(conversation.state.leadId).toBe(row?.id);
  });

  test("escalation is idempotent per conversation and category", async () => {
    const tc = await newConversation();
    const first = await escalate.execute({ category: "billing", reason: "Disputed invoice" }, tc);
    const again = await escalate.execute({ category: "billing", reason: "Still disputed" }, tc);
    expect(first).toMatchObject({ alreadyOpen: false });
    expect(again).toMatchObject({ alreadyOpen: true });
    const rows = await db
      .select()
      .from(escalation)
      .where(eq(escalation.conversationId, tc.conversationId ?? ""));
    expect(rows).toHaveLength(1);
  });
});
