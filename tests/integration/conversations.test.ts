import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isAppError, type RequestContext } from "@repo/core";
import { agentsRepo, conversationsRepo, createCatalog, freezeAgentConfig } from "@repo/harness";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(2);
const [orgA = "", orgB = ""] = orgs.ids;
const visitor = (visitorId: string, orgId = orgA): RequestContext => ({
  principal: { kind: "visitor", visitorId, orgId },
  requestId: "t",
});
const code = (e: unknown) => (isAppError(e) ? e.code : e);

let open = { id: "", agentId: "", agentVersionId: "", channel: "public" };

beforeAll(async () => {
  const repo = agentsRepo(db, adminCtx(orgA));
  const draft = { schemaVersion: 1, name: "Support", audience: "public", instructions: "Help." };
  const agentId = await repo.saveDraft("support", draft);
  const frozen = await freezeAgentConfig(draft, {
    catalog: createCatalog({ tools: [], skills: [] }),
    resolveModelId: (id) => id,
    readyVersionIds: async () => [],
  });
  const { id: agentVersionId } = await repo.createVersion(agentId, frozen);
  open = { id: crypto.randomUUID(), agentId, agentVersionId, channel: "public" };
});
afterAll(() => orgs.cleanup());

describe("conversations repo", () => {
  test("the owner can reopen the conversation; anyone else gets 404", async () => {
    await conversationsRepo(db, visitor("alice")).open(open);
    expect((await conversationsRepo(db, visitor("alice")).open(open)).visitorId).toBe("alice");
    expect(
      code(
        await conversationsRepo(db, visitor("mallory"))
          .open(open)
          .catch((e) => e),
      ),
    ).toBe("NOT_FOUND");
    expect(
      code(
        await conversationsRepo(db, visitor("alice", orgB))
          .get(open.id)
          .catch((e) => e),
      ),
    ).toBe("NOT_FOUND");
  });

  test("a resent client message id is rejected, so it can't start a second turn", async () => {
    const repo = conversationsRepo(db, visitor("alice"));
    const msg = { uiId: "m1", parts: [{ type: "text", text: "hi" }] };
    await repo.addUserMessage(open.id, msg);
    expect(code(await repo.addUserMessage(open.id, msg).catch((e) => e))).toBe("CONFLICT");
    await repo.addAssistantMessage(open.id, {
      uiId: "a1",
      parts: [{ type: "text", text: "hello" }],
      runId: "r",
    });
    expect((await repo.messages(open.id)).map((m) => [m.id, m.role])).toEqual([
      ["m1", "user"],
      ["a1", "assistant"],
    ]);
  });

  test("admin list is org-scoped; another org sees none of these conversations", async () => {
    const listed = await conversationsRepo(db, adminCtx(orgA)).list();
    expect(listed.some((c) => c.id === open.id)).toBe(true);
    expect(await conversationsRepo(db, adminCtx(orgB)).list()).toEqual([]);
    const visitorError = await conversationsRepo(db, visitor("alice"))
      .list()
      .catch((e: unknown) => e);
    expect(code(visitorError)).toBe("FORBIDDEN");
  });

  test("state patches merge instead of overwriting", async () => {
    const repo = conversationsRepo(db, visitor("alice"));
    await repo.patchState(open.id, { intent: "sales" });
    const state = await repo.patchState(open.id, { leadId: "l1" });
    expect(state).toEqual({ intent: "sales", leadId: "l1" });
  });
});
