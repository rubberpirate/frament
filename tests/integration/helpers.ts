import { createDb, loadEnv, type Principal, type RequestContext } from "@repo/core";
import { organization } from "@repo/core/schema";
import { type FrozenVersion, releasesRepo } from "@repo/harness";
import { inArray } from "drizzle-orm";

export const env = loadEnv();
export const { db } = createDb(env.DATABASE_URL);

/** Creates throwaway orgs with unique ids and returns a cleanup that deletes them (FK cascades remove their rows). */
export async function createTestOrgs(count: number) {
  const run = crypto.randomUUID().slice(0, 8);
  const ids = Array.from({ length: count }, (_, i) => `test-${run}-${i}`);
  await db.insert(organization).values(ids.map((id) => ({ id, name: id, slug: id, createdAt: new Date() })));
  return {
    ids,
    cleanup: async () => {
      await db.delete(organization).where(inArray(organization.id, ids));
    },
  };
}

/** Takes a frozen config through the full release gate with a passing eval, as a test fixture. */
export async function publishForTest(ctx: RequestContext, agentId: string, frozen: FrozenVersion) {
  const releases = releasesRepo(db, ctx);
  const version = await releases.createCandidate(agentId, frozen);
  const run = await releases.startEval(version.id);
  await releases.finishEval(run, { total: 1, passed: 1, mandatoryFailed: 0, report: [] });
  await releases.approve(version.id);
  await releases.publish(version.id);
  return version;
}

export function adminCtx(orgId: string): RequestContext {
  const principal: Principal = { kind: "user", userId: "test-user", orgId, role: "admin" };
  return { principal, requestId: "test" };
}
