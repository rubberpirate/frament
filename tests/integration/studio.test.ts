import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createCapabilityCatalog, openStudioConversation, studioTools } from "@repo/capabilities";
import { isAppError, type RequestContext } from "@repo/core";
import { agentsRepo, buildToolSet, conversationsRepo, type ToolContext } from "@repo/harness";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(1);
const orgId = orgs.ids[0] ?? "";
const ctx = adminCtx(orgId);
const collections = async () => [{ slug: "orbitly-kb", name: "KB" }];
const catalog = createCapabilityCatalog({ db, search: async () => [], studio: { collections } });
const tools = studioTools({ db, catalog, collections });

let builderId = "";
const conversationId = crypto.randomUUID();
const tc = (who: RequestContext = ctx): ToolContext => ({
  ctx: who,
  runId: "r",
  conversationId,
  channel: "playground",
  abortSignal: new AbortController().signal,
  knowledge: { documentVersionIds: [], topK: 4 },
});
const call = (id: string, input: unknown) => {
  const tool = tools.find((t) => t.id === id);
  if (!tool) throw new Error(`missing tool ${id}`);
  return tool.execute(input as never, tc());
};

beforeAll(async () => {
  builderId = await agentsRepo(db, ctx).saveDraft("builder", {
    schemaVersion: 1,
    name: "Builder",
    audience: "internal",
    instructions: "Build agents.",
  });
  await openStudioConversation(db, ctx, { conversationId, builderAgentId: builderId, targetAgentId: null });
});
afterAll(() => orgs.cleanup());

describe("studio tools", () => {
  test("creates a draft from catalog capabilities and records a revision", async () => {
    const created = (await call("studio.create_agent", {
      slug: "handbook-bot",
      patch: {
        name: "Handbook Bot",
        audience: "internal",
        instructions: "Answer questions from the handbook only.",
        skills: [{ id: "knowledge.grounded_answering", version: 2 }],
        knowledge: { collectionIds: ["orbitly-kb"] },
      },
    })) as { created: boolean };
    expect(created.created).toBe(true);
    const draft = (await call("studio.get_draft", {})) as { revision: number; config: { skills: unknown[] } };
    expect(draft.revision).toBe(1);
    expect(draft.config.skills).toHaveLength(1);
  });

  test("a tool that is not in the catalog is rejected before anything is saved", async () => {
    const before = (await conversationsRepo(db, ctx).get(conversationId)).state;
    const error = await call("studio.update_draft", {
      patch: { tools: [{ id: "admin.export_leads", version: 1 }] },
      reason: "nope",
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((await conversationsRepo(db, ctx).get(conversationId)).state).toEqual(before);
  });

  test("an unknown knowledge collection is rejected", async () => {
    const error = await call("studio.update_draft", {
      patch: { knowledge: { collectionIds: ["not-a-collection"] } },
      reason: "bad",
    }).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("VALIDATION_FAILED");
  });

  test("an analyst is not even offered the Studio tools", () => {
    const analyst: RequestContext = {
      principal: { kind: "user", userId: "a", orgId, role: "analyst" },
      requestId: "t",
    };
    const set = buildToolSet([...tools], tc(analyst), { maxToolCallsPerTurn: 4 });
    expect(Object.keys(set)).toHaveLength(0);
  });
});
