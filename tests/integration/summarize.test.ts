import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  ContactForm,
  consentPatch,
  leadsRepo,
  Qualification,
  summarizeConversation,
} from "@repo/capabilities";
import type { RequestContext } from "@repo/core";
import { agentsRepo, conversationsRepo, createCatalog, freezeAgentConfig } from "@repo/harness";
import { MockLanguageModelV4 } from "ai/test";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(1);
const orgId = orgs.ids[0] ?? "";
const visitor: RequestContext = { principal: { kind: "visitor", visitorId: "v", orgId }, requestId: "t" };
const worker: RequestContext = {
  principal: { kind: "service", apiKeyId: "worker", orgId, scopes: [] },
  requestId: "t",
};

function modelReplying(...texts: string[]) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      prompts.push(JSON.stringify(options.prompt));
      return {
        content: [{ type: "text", text: texts[prompts.length - 1] ?? "" }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
  return { model, prompts };
}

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

async function conversationWithLead() {
  const id = crypto.randomUUID();
  const repo = conversationsRepo(db, visitor);
  await repo.open({ id, ...agent, channel: "public" });
  await repo.addUserMessage(id, {
    uiId: "u1",
    parts: [{ type: "text", text: "Demo please, I'm ana@acme.com" }],
  });
  await repo.addAssistantMessage(id, { uiId: "a1", parts: [{ type: "text", text: "Sure!" }], runId: "r" });
  const contact = ContactForm.parse({ name: "Ana", email: "ana@acme.com" });
  const { leadId } = await leadsRepo(db, visitor).upsert({
    contact,
    qualification: Qualification.parse({}),
    consent: { granted: true, at: "now", textVersion: "v1" },
    sourceConversationId: id,
  });
  await repo.patchState(id, { ...consentPatch({ granted: true, contact }), leadId });
  return { id, leadId };
}

describe("conversation summarizer", () => {
  test("stores intent, summary and next action on the conversation and its lead, without sending raw emails", async () => {
    const { id, leadId } = await conversationWithLead();
    const { model, prompts } = modelReplying(
      '{"intent":"sales","summary":"Wants a demo of Trace.","nextAction":"Book a demo call."}',
    );
    await summarizeConversation({ db, model }, worker, id);

    expect(await conversationsRepo(db, worker).get(id)).toMatchObject({
      intent: "sales",
      summary: "Wants a demo of Trace.",
      nextAction: "Book a demo call.",
    });
    expect(await leadsRepo(db, worker).get(leadId)).toMatchObject({ nextAction: "Book a demo call." });
    expect(prompts[0]).not.toContain("ana@acme.com");
  });

  test("falls back to a safe summary when the model output stays invalid", async () => {
    const { id } = await conversationWithLead();
    const { model } = modelReplying("nope", '{"intent":"buying"}');
    await summarizeConversation({ db, model }, worker, id);
    expect(await conversationsRepo(db, worker).get(id)).toMatchObject({
      intent: null,
      summary: "Automatic summary unavailable.",
    });
  });
});
