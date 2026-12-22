// Ingests every pending knowledge version so Compose can publish agents before the worker is up.
import { createDb, createFsBlobStore, createModels, knowledgeRepo, loadEnv } from "@repo/core";
import { documentVersion } from "@repo/core/schema";
import { eq } from "drizzle-orm";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const embedder = createModels(env).embedder();
const pending = await db.select().from(documentVersion).where(eq(documentVersion.status, "pending"));

for (const row of pending) {
  const ctx = {
    principal: { kind: "service" as const, apiKeyId: "bootstrap", orgId: row.orgId, scopes: [] },
    requestId: `bootstrap:${row.id}`,
  };
  await knowledgeRepo({ db, blobs: createFsBlobStore(env.BLOB_DIR), embedder }, ctx).ingest(row.id);
  console.log(`ingested ${row.id}`);
}

console.log(`${pending.length} pending document(s) ingested.`);
await pool.end();
