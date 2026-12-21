// Hybrid search over the Orbitly knowledge base. Usage: bun run kb:search "SOC 2" [--collection orbitly-handbook]
import { parseArgs } from "node:util";
import {
  createDb,
  createFsBlobStore,
  createModels,
  knowledgeRepo,
  loadEnv,
  type RequestContext,
  retrieve,
} from "@repo/core";
import { knowledgeCollection, organization } from "@repo/core/schema";
import { and, eq } from "drizzle-orm";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { collection: { type: "string", default: "orbitly-kb" }, top: { type: "string", default: "5" } },
});
const query = positionals.join(" ");
if (!query) throw new Error('Usage: bun run kb:search "your question" [--collection slug] [--top n]');

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const embedder = createModels(env).embedder();

const [org] = await db.select().from(organization).where(eq(organization.slug, "orbitly"));
if (!org) throw new Error("Orbitly org not found; run `bun run seed` first");
const ctx: RequestContext = {
  principal: { kind: "service", apiKeyId: "kb-search", orgId: org.id, scopes: [] },
  requestId: "kb-search",
};
const [collection] = await db
  .select()
  .from(knowledgeCollection)
  .where(and(eq(knowledgeCollection.orgId, org.id), eq(knowledgeCollection.slug, values.collection)));
if (!collection) throw new Error(`Collection ${values.collection} not found; run \`bun run kb:seed\` first`);

const kb = knowledgeRepo({ db, blobs: createFsBlobStore(env.BLOB_DIR), embedder }, ctx);
const versionIds = await kb.readyVersionIds([collection.id]);
const results = await retrieve(db, ctx, embedder, {
  documentVersionIds: versionIds,
  query,
  topK: Number(values.top),
});

console.log(`"${query}" in ${values.collection} (${versionIds.length} ready documents)\n`);
if (results.length === 0) console.log("No relevant passages found.");
results.forEach((r, i) => {
  const snippet = r.content.replace(/\s+/g, " ").slice(0, 140);
  console.log(`[${i + 1}] ${r.score.toFixed(4)}  ${r.sourcePath} › ${r.headingPath}\n     ${snippet}…\n`);
});
await pool.end();
