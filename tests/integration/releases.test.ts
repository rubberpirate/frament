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

  test("latestEval returns the most recent run for a version", async () => {
    const releases = releasesRepo(db, admin);
    const { id } = await releases.createCandidate(agentId, await freeze("Latest eval."));
    const runId = await releases.startEval(id);
    await releases.finishEval(runId, { total: 1, passed: 1, mandatoryFailed: 0, report: [] });
    expect(await releases.latestEval(id)).toMatchObject({ id: runId, status: "completed", passed: 1 });
  });

  test("another org gets 404 for every release action", async () => {
    const other = releasesRepo(db, adminCtx(orgB));
    expect(await code(other.startEval(v1))).toBe("NOT_FOUND");
    expect(await code(other.publish(v1))).toBe("NOT_FOUND");
    expect(await code(other.rollback(agentId))).toBe("NOT_FOUND");
  });

  test("publishing stores a release artifact with the frozen config and eval result", async () => {
    const files = new Map<string, Uint8Array>();
    const blobs = {
      put: async (k: string, b: Uint8Array) => void files.set(k, b),
      get: async (k: string) => files.get(k) ?? null,
      delete: async (k: string) => void files.delete(k),
    };
    const releases = releasesRepo(db, admin, { blobs });
    const { id } = await releases.createCandidate(agentId, await freeze("With artifact."));
    await releases.finishEval(await releases.startEval(id), {
      total: 2,
      passed: 2,
      mandatoryFailed: 0,
      report: { ok: 1 },
    });
    await releases.approve(id);
    await releases.publish(id);
    const artifact = JSON.parse(new TextDecoder().decode((await releases.artifact(id)) ?? new Uint8Array()));
    expect(artifact).toMatchObject({
      config: { instructions: "With artifact." },
      evaluation: { passRate: 1, mandatoryFailed: 0, report: { ok: 1 } },
      publishedBy: "user:test-user",
    });
    expect(artifact.configHash).toHaveLength(64);
  });

  test("a failing artifact write rolls the publish back", async () => {
    const failing = {
      put: () => Promise.reject(new Error("disk full")),
      get: async () => null,
      delete: async () => {},
    };
    const releases = releasesRepo(db, admin, { blobs: failing });
    const before = await live();
    const { id } = await releases.createCandidate(agentId, await freeze("Never live."));
    await releases.finishEval(await releases.startEval(id), {
      total: 1,
      passed: 1,
      mandatoryFailed: 0,
      report: [],
    });
    await releases.approve(id);
    await expect(releases.publish(id)).rejects.toThrow("disk full");
    expect(await live()).toBe(before);
  });

  test("publish a new version, roll back to the previous one, restore an older one, then forward again", async () => {
    const releases = releasesRepo(db, admin);
    const before = await live();
    const v2 = (await publishForTest(admin, agentId, await freeze("Version two."))).id;
    expect(await live()).toBe("Version two.");

    await releases.rollback(agentId);
    expect(await live()).toBe(before);

    await releases.rollback(agentId, v1);
    expect(await live()).toBe("Version one.");
    expect(await code(releases.rollback(agentId, v1))).toBe("CONFLICT");

    await releases.rollback(agentId, v2);
    expect(await live()).toBe("Version two.");
  });
});
