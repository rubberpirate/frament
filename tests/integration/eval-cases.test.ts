import { afterAll, describe, expect, test } from "bun:test";
import path from "node:path";
import { casesForVersion } from "@repo/capabilities";
import { agentsRepo, createCatalog, freezeAgentConfig, releasesRepo } from "@repo/harness";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const orgs = await createTestOrgs(1);
const orgId = orgs.ids[0] ?? "";
const ctx = adminCtx(orgId);
const deps = {
  catalog: createCatalog({ tools: [], skills: [] }),
  resolveModelId: (id: string) => id,
  readyVersionIds: async () => [],
};
const agentsDir = path.resolve(import.meta.dir, "../..", "agents");

afterAll(() => orgs.cleanup());

describe("eval cases for a version", () => {
  test("uses the cases frozen with the version", async () => {
    const agents = agentsRepo(db, ctx);
    const agentId = await agents.saveDraft("frozen-evals", {
      schemaVersion: 1,
      name: "Frozen",
      audience: "internal",
      instructions: "Answer briefly.",
    });
    const frozen = [
      { id: "hello", category: "knowledge", turns: [{ user: "hi" }], assert: [{ contains: "hi" }] },
    ];
    await agents.saveEvalCases(agentId, frozen);
    const version = await releasesRepo(db, ctx).createCandidate(
      agentId,
      await freezeAgentConfig((await agents.getDraft(agentId)).config, deps),
    );
    const cases = await casesForVersion(db, ctx, version.id, "sdr-support", agentsDir);
    expect(cases.map((c) => c.id)).toEqual(["hello"]);
  });

  test("falls back to the YAML dataset when the version has no frozen cases", async () => {
    const agents = agentsRepo(db, ctx);
    const agentId = await agents.saveDraft("yaml-evals", {
      schemaVersion: 1,
      name: "Yaml",
      audience: "public",
      instructions: "Answer briefly.",
      evaluation: { datasetId: "sdr-support" },
    });
    const version = await releasesRepo(db, ctx).createCandidate(
      agentId,
      await freezeAgentConfig((await agents.getDraft(agentId)).config, deps),
    );
    expect(await agents.versionEvalCases(version.id)).toBeNull();
    const cases = await casesForVersion(db, ctx, version.id, "sdr-support", agentsDir);
    expect(cases.length).toBeGreaterThan(20);
  });
});
