// Loads agents/*/agent.yaml into the seeded Orbitly org: saves the draft and freezes it as a release candidate.
// Nothing goes live here; candidates are evaluated, approved and published with `bun run release`.
// Idempotent: a config identical to the latest version (same hash) is skipped.
import path from "node:path";
import { createCapabilityCatalog } from "@repo/capabilities";
import {
  AppError,
  createDb,
  createFsBlobStore,
  createModels,
  knowledgeRepo,
  loadEnv,
  retrieve,
} from "@repo/core";
import { agentsRepo, freezeAgentConfig, parseDataset, releasesRepo } from "@repo/harness";
import { orbitlyAdmin } from "./admin-context.ts";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const models = createModels(env);
const embedder = models.embedder();
const ctx = await orbitlyAdmin(db, "agents-seed");

const kb = knowledgeRepo({ db, blobs: createFsBlobStore(env.BLOB_DIR), embedder }, ctx);
const deps = {
  catalog: createCapabilityCatalog({
    db,
    search: (c, input) => retrieve(db, c, embedder, input),
    studio: { collections: () => kb.listCollections() },
  }),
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
    const evalsFile = Bun.file(path.join(root, slug, "evals.yaml"));
    if (await evalsFile.exists()) {
      await agents.saveEvalCases(agentId, parseDataset(Bun.YAML.parse(await evalsFile.text())));
    }
    const frozen = await freezeAgentConfig(draft, deps);
    if (
      frozen.resolved.knowledgeVersionIds.length === 0 &&
      frozen.config.knowledge.collectionIds.length > 0
    ) {
      throw new Error("no ready knowledge yet; run `bun run kb:seed` and the worker first");
    }
    const [latest] = await agents.versions(agentId);
    if (latest?.configHash === frozen.configHash) {
      console.log(`${slug}: unchanged (v${latest.number} is ${latest.status}${latest.live ? ", live" : ""})`);
      continue;
    }
    const version = await releasesRepo(db, ctx).createCandidate(agentId, frozen);
    console.log(
      `${slug}: candidate v${version.number} (${frozen.resolved.modelId}, ${frozen.resolved.tools.length} tools, ` +
        `${frozen.resolved.knowledgeVersionIds.length} documents). Next: bun run release ${slug} status`,
    );
  } catch (error) {
    const details = error instanceof AppError ? JSON.stringify(error.details ?? "") : "";
    console.error(`${slug}: ${error instanceof Error ? error.message : error} ${details}`);
    process.exitCode = 1;
  }
}
await pool.end();
