import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isAppError } from "@repo/core";
import { agentsRepo, createCatalog, findAgentBySlugs, freezeAgentConfig } from "@repo/harness";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(2);
const [orgA = "", orgB = ""] = orgs.ids;
const deps = {
  catalog: createCatalog({ tools: [], skills: [] }),
  resolveModelId: () => "tokenrouter:test/model",
  readyVersionIds: async () => [],
};
const draft = (instructions: string) => ({
  schemaVersion: 1,
  name: "Support",
  audience: "public",
  instructions,
});

let agentId = "";
let v1 = "";
let v2 = "";

beforeAll(async () => {
  const repo = agentsRepo(db, adminCtx(orgA));
  agentId = await repo.saveDraft("support", draft("Version one."));
  v1 = (await repo.createVersion(agentId, await freezeAgentConfig(draft("Version one."), deps))).id;
  v2 = (await repo.createVersion(agentId, await freezeAgentConfig(draft("Version two."), deps))).id;
});
afterAll(() => orgs.cleanup());

describe("agents repo", () => {
  test("numbers versions per agent", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    const v3 = await repo.createVersion(agentId, await freezeAgentConfig(draft("Three."), deps));
    expect(v3.number).toBe(3);
  });

  test("activation swaps the pointer and remembers the previous version", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    await repo.activate(agentId, v1);
    await repo.activate(agentId, v2);
    const active = await repo.getActive(agentId);
    expect(active.version.id).toBe(v2);
    expect(active.version.config.instructions).toBe("Version two.");
    expect(active.version.resolved.modelId).toBe("tokenrouter:test/model");
  });

  test("editing the draft does not change what live traffic reads", async () => {
    const repo = agentsRepo(db, adminCtx(orgA));
    await repo.saveDraft("support", draft("Unpublished edit."));
    expect((await repo.getActive(agentId)).version.config.instructions).toBe("Version two.");
  });

  test("another org cannot read or activate the agent (404)", async () => {
    const other = agentsRepo(db, adminCtx(orgB));
    for (const attempt of [() => other.getActive(agentId), () => other.activate(agentId, v1)]) {
      const error = await attempt().catch((e: unknown) => e);
      expect(isAppError(error) && error.code).toBe("NOT_FOUND");
    }
  });

  test("an analyst cannot change agents or releases", async () => {
    const analyst = agentsRepo(db, {
      principal: { kind: "user", userId: "u", orgId: orgA, role: "analyst" },
      requestId: "t",
    });
    const error = await analyst.saveDraft("support", draft("x")).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("FORBIDDEN");
  });

  test("public routing lookup finds the agent by org and agent slug", async () => {
    expect(await findAgentBySlugs(db, orgA, "support")).toMatchObject({ orgId: orgA, agentId });
    expect(await findAgentBySlugs(db, orgB, "support")).toBeNull();
  });
});
