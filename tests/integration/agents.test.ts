import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isAppError } from "@repo/core";
import { agentsRepo, createCatalog, findAgentBySlugs, freezeAgentConfig, releasesRepo } from "@repo/harness";
import { adminCtx, createTestOrgs, db, publishForTest } from "./helpers.ts";

const orgs = await createTestOrgs(2);
const [orgA = "", orgB = ""] = orgs.ids;
const deps = {
  catalog: createCatalog({ tools: [], skills: [] }),
  resolveModelId: () => "groq:test/model",
  readyVersionIds: async () => [],
};
const draft = (instructions: string) => ({
  schemaVersion: 1,
  name: "Support",
  audience: "public",
  instructions,
});

let agentId = "";

beforeAll(async () => {
  const repo = agentsRepo(db, adminCtx(orgA));
  agentId = await repo.saveDraft("support", draft("Version one."));
  await publishForTest(adminCtx(orgA), agentId, await freezeAgentConfig(draft("Version one."), deps));
});
afterAll(() => orgs.cleanup());

describe("agents repo", () => {
  test("numbers versions per agent", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    const v2 = await repo.createVersion(agentId, await freezeAgentConfig(draft("Two."), deps));
    expect(v2.number).toBe(2);
  });

  test("every draft save is kept as a revision; analysts cannot read drafts", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    await repo.saveDraft("support", draft("Revision A."));
    await repo.saveDraft("support", draft("Revision B."));
    const saved = await repo.getDraft(agentId);
    expect(saved.config.instructions).toBe("Revision B.");
    expect((await repo.revisions(agentId)).slice(0, 2).map((r) => [r.revision, r.author])).toEqual([
      [saved.revision, "user:test-user"],
      [saved.revision - 1, "user:test-user"],
    ]);
    expect((await repo.list()).find((a) => a.id === agentId)?.draftRevision).toBe(saved.revision);
    const analyst = agentsRepo(db, {
      principal: { kind: "user", userId: "u", orgId: orgA, role: "analyst" },
      requestId: "t",
    });
    const error = await analyst.getDraft(agentId).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("FORBIDDEN");
  });

  test("live traffic reads the frozen version, not the draft", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    await repo.saveDraft("support", draft("Unpublished edit."));
    const active = await repo.getActive(agentId);
    expect(active.version.config.instructions).toBe("Version one.");
    expect(active.version.resolved.modelId).toBe("groq:test/model");
  });

  test("another org cannot read the agent (404)", async () => {
    const error = await agentsRepo(db, adminCtx(orgB))
      .getActive(agentId)
      .catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("NOT_FOUND");
  });

  test("an analyst cannot change agents", async () => {
    const analyst = agentsRepo(db, {
      principal: { kind: "user", userId: "u", orgId: orgA, role: "analyst" },
      requestId: "t",
    });
    const error = await analyst.saveDraft("support", draft("x")).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("FORBIDDEN");
  });

  test("a candidate freezes the draft's eval cases; later draft edits do not change them", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    const cases = [
      {
        id: "greets",
        category: "knowledge",
        turns: [{ user: "hello" }],
        assert: [{ contains: "hello" }],
      },
    ];
    await repo.saveEvalCases(agentId, cases);
    const version = await releasesRepo(db, adminCtx(orgA)).createCandidate(
      agentId,
      await freezeAgentConfig(draft("Frozen cases."), deps),
    );
    await repo.saveEvalCases(agentId, [{ ...cases[0], id: "changed" }]);
    expect(await repo.versionEvalCases(version.id)).toEqual(cases);
    expect(await repo.evalCases(agentId)).toEqual([{ ...cases[0], id: "changed" }]);
  });

  test("public routing lookup finds the agent by org and agent slug", async () => {
    expect(await findAgentBySlugs(db, orgA, "support")).toMatchObject({ orgId: orgA, agentId });
    expect(await findAgentBySlugs(db, orgB, "support")).toBeNull();
  });
});
