// Registers the agents/*/knowledge files for the seeded Orbitly org and enqueues ingestion jobs for the worker.
// Idempotent: unchanged files reuse their version, and ready versions are not re-queued.
import path from "node:path";
import {
  createDb,
  createFsBlobStore,
  createJobQueue,
  createModels,
  defineIngestJob,
  knowledgeRepo,
  loadEnv,
  type RequestContext,
} from "@repo/core";
import { organization } from "@repo/core/schema";
import { eq } from "drizzle-orm";

const COLLECTIONS = [
  { slug: "orbitly-kb", name: "Orbitly product knowledge", dir: "agents/sdr-support/knowledge" },
  { slug: "orbitly-handbook", name: "Orbitly employee handbook", dir: "agents/employee-knowledge/knowledge" },
];

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const queue = createJobQueue(env.DATABASE_URL);
const ingestJob = defineIngestJob(queue);

const [org] = await db.select().from(organization).where(eq(organization.slug, "orbitly"));
if (!org) throw new Error("Orbitly org not found; run `bun run seed` first");
const ctx: RequestContext = {
  principal: { kind: "service", apiKeyId: "kb-seed", orgId: org.id, scopes: [] },
  requestId: "kb-seed",
};
const kb = knowledgeRepo(
  { db, blobs: createFsBlobStore(env.BLOB_DIR), embedder: createModels(env).embedder() },
  ctx,
);

const root = path.resolve(import.meta.dir, "..");
let queued = 0;
for (const c of COLLECTIONS) {
  const collectionId = await kb.ensureCollection(c.slug, c.name);
  for await (const fileName of new Bun.Glob("*.{md,txt,pdf}").scan(path.join(root, c.dir))) {
    const bytes = new Uint8Array(await Bun.file(path.join(root, c.dir, fileName)).arrayBuffer());
    const { versionId, created } = await kb.registerUpload({ collectionId, fileName, bytes });
    const { status } = await kb.getVersion(versionId);
    if (status !== "ready") {
      await ingestJob.send({ orgId: org.id, versionId }, { singletonKey: versionId });
      queued += 1;
    }
    console.log(`${c.slug}/${fileName}: ${created ? "new version" : "unchanged"}, ${status}`);
  }
}

console.log(`\n${queued} ingestion job(s) queued. Start the worker with \`bun run worker\` to process them.`);
await queue.stop();
await pool.end();
