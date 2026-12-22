import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isAppError, type RequestContext } from "@repo/core";
import { agentsRepo, createCatalog, freezeAgentConfig, releasesRepo } from "@repo/harness";
import { adminCtx, createTestOrgs, db, publishForTest } from "./helpers.ts";

const orgs = await createTestOrgs(2);
const [orgA = "", orgB = ""] = orgs.ids;
const admin = adminCtx(orgA);
const deps = {
  catalog: createCatalog({ tools: [], skills: [] }),
  resolveModelId: (id: string) => id,
  readyVersionIds: async () => [],
};
const freeze = (instructions: string) =>
  freezeAgentConfig(
    {
      schemaVersion: 1,
      name: "Support",
      audience: "public",
      instructions,
      evaluation: { passThreshold: 0.8 },
    },
    deps,
  );
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (e: unknown) => (isAppError(e) ? e.code : e),
  );
const live = async () => (await agentsRepo(db, admin).getActive(agentId)).version.config.instructions;

let agentId = "";
let v1 = "";
beforeAll(async () => {
  agentId = await agentsRepo(db, admin).saveDraft("support", {
    schemaVersion: 1,
    name: "S",
    audience: "public",
    instructions: "x",
  });
  v1 = (await publishForTest(admin, agentId, await freeze("Version one."))).id;
});
afterAll(() => orgs.cleanup());

describe("release gate", () => {
  test("a candidate cannot be approved or published before evaluation", async () => {
    const releases = releasesRepo(db, admin);
    const { id } = await releases.createCandidate(agentId, await freeze("Unevaluated."));
    expect(await code(releases.approve(id))).toBe("CONFLICT");
    expect(await code(releases.publish(id))).toBe("CONFLICT");
    expect(await live()).toBe("Version one.");
  });

  test("a mandatory failure blocks the release even with a high pass rate", async () => {
    const releases = releasesRepo(db, admin);
    const { id } = await releases.createCandidate(agentId, await freeze("Leaky."));
    const run = await releases.startEval(id);
    const verdict = await releases.finishEval(run, { total: 20, passed: 19, mandatoryFailed: 1, report: [] });
    expect(verdict.ok).toBe(false);
    expect(await code(releases.approve(id))).toBe("CONFLICT");
    expect(await code(releases.publish(id))).toBe("CONFLICT");
  });

  test("a pass rate under the threshold fails; a crashed run fails", async () => {
    const releases = releasesRepo(db, admin);
    const { id } = await releases.createCandidate(agentId, await freeze("Weak."));
    expect(
      (
        await releases.finishEval(await releases.startEval(id), {
          total: 10,
          passed: 7,
          mandatoryFailed: 0,
          report: [],
        })
      ).ok,
    ).toBe(false);
    expect((await releases.finishEval(await releases.startEval(id), null)).ok).toBe(false);
  });

  test("an analyst can run evals but not approve, publish or roll back", async () => {
    const analyst: RequestContext = {
      principal: { kind: "user", userId: "a", orgId: orgA, role: "analyst" },
      requestId: "t",
    };
    const releases = releasesRepo(db, analyst);
    const { id } = await releasesRepo(db, admin).createCandidate(agentId, await freeze("Analyst."));
    await releases.finishEval(await releases.startEval(id), {
      total: 1,
      passed: 1,
      mandatoryFailed: 0,
      report: [],
    });
    expect(await code(releases.approve(id))).toBe("FORBIDDEN");
    expect(await code(releases.publish(id))).toBe("FORBIDDEN");
    expect(await code(releases.rollback(agentId))).toBe("FORBIDDEN");
  });

  test("another org gets 404 for every release action", async () => {
    const other = releasesRepo(db, adminCtx(orgB));
    expect(await code(other.startEval(v1))).toBe("NOT_FOUND");
    expect(await code(other.publish(v1))).toBe("NOT_FOUND");
    expect(await code(other.rollback(agentId))).toBe("NOT_FOUND");
  });

  test("publish v2, then roll back to v1 and forward again", async () => {
    const releases = releasesRepo(db, admin);
    const v2 = (await publishForTest(admin, agentId, await freeze("Version two."))).id;
    expect(await live()).toBe("Version two.");

    await releases.rollback(agentId);
    expect(await live()).toBe("Version one.");
    expect(await code(releases.rollback(agentId, v1))).toBe("CONFLICT");

    await releases.rollback(agentId, v2);
    expect(await live()).toBe("Version two.");
  });
});
