// Loads agents/*/agent.yaml into the seeded Orbitly org: saves the draft, freezes it and makes it live.
// Bootstrap only: Phase 5's release flow (evals + approval) replaces the direct activation below.
// Idempotent: an unchanged config (same hash as the live version) is skipped.
import path from "node:path";
import { createCapabilityCatalog } from "@repo/capabilities";
import {
  AppError,
  createDb,
  createFsBlobStore,
  createModels,
  knowledgeRepo,
  loadEnv,
  type RequestContext,
  retrieve,
} from "@repo/core";
import { member, organization, user } from "@repo/core/schema";
import { agentsRepo, freezeAgentConfig } from "@repo/harness";
import { and, eq } from "drizzle-orm";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const models = createModels(env);
const embedder = models.embedder();

const [owner] = await db
  .select({ orgId: organization.id, userId: user.id })
  .from(member)
  .innerJoin(organization, eq(organization.id, member.organizationId))
  .innerJoin(user, eq(user.id, member.userId))
  .where(and(eq(organization.slug, "orbitly"), eq(user.email, "admin@orbitly.test")));
if (!owner) throw new Error("Orbitly admin not found; run `bun run seed` first");
const ctx: RequestContext = {
  principal: { kind: "user", userId: owner.userId, orgId: owner.orgId, role: "owner" },
  requestId: "agents-seed",
};

const kb = knowledgeRepo({ db, blobs: createFsBlobStore(env.BLOB_DIR), embedder }, ctx);
const deps = {
  catalog: createCapabilityCatalog({ db, search: (c, input) => retrieve(db, c, embedder, input) }),
  resolveModelId: models.resolveChatId,
  readyVersionIds: async (slugs: string[]) => kb.readyVersionIds(await kb.collectionIdsBySlug(slugs)),
};
const agents = agentsRepo(db, ctx);
const root = path.resolve(import.meta.dir, "..", "agents");

for await (const file of new Bun.Glob("*/agent.yaml").scan(root)) {
  const slug = path.dirname(file);
  try {
    const draft: unknown = Bun.YAML.parse(await Bun.file(path.join(root, file)).text());
    const agentId = await agents.saveDraft(slug, draft);
    const frozen = await freezeAgentConfig(draft, deps);
    if (
      frozen.resolved.knowledgeVersionIds.length === 0 &&
      frozen.config.knowledge.collectionIds.length > 0
    ) {
      throw new Error("no ready knowledge yet; run `bun run kb:seed` and the worker first");
    }
    const active = await agents.getActive(agentId).catch(() => null);
    if (active?.version.configHash === frozen.configHash) {
      console.log(`${slug}: unchanged (v${active.version.number} live)`);
      continue;
    }
    const version = await agents.createVersion(agentId, frozen);
    await agents.activate(agentId, version.id);
    console.log(
      `${slug}: v${version.number} live (${frozen.resolved.modelId}, ${frozen.resolved.tools.length} tools, ` +
        `${frozen.resolved.knowledgeVersionIds.length} documents) → /c/orbitly/${slug}`,
    );
  } catch (error) {
    const details = error instanceof AppError ? JSON.stringify(error.details ?? "") : "";
    console.error(`${slug}: ${error instanceof Error ? error.message : error} ${details}`);
    process.exitCode = 1;
  }
}
await pool.end();
