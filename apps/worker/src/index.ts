// Background worker: consumes durable jobs from Postgres. Run with `bun run worker`.
import path from "node:path";
import {
  capabilityEvalExtensions,
  createCapabilityCatalog,
  defineEvalJob,
  defineSummarizeJob,
  handleEval,
  handleSummarize,
  stateForPrompt,
} from "@repo/capabilities";
import {
  createDb,
  createFsBlobStore,
  createJobQueue,
  createModels,
  defineIngestJob,
  handleIngest,
  loadEnv,
  redactUrl,
  retrieve,
} from "@repo/core";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const queue = createJobQueue(env.DATABASE_URL);
const models = createModels(env);
const deps = { db, blobs: createFsBlobStore(env.BLOB_DIR), embedder: models.embedder() };

await defineIngestJob(queue).work(handleIngest(deps));
await defineSummarizeJob(queue).work(handleSummarize({ db, model: models.chat("chat-fast").model }));
await defineEvalJob(queue).work(
  handleEval({
    db,
    catalog: createCapabilityCatalog({ db, search: (c, input) => retrieve(db, c, deps.embedder, input) }),
    chatModel: models.chat,
    judge: models.chat("chat-fast").model,
    extensions: capabilityEvalExtensions(db),
    renderState: stateForPrompt,
    agentsDir: path.resolve(import.meta.dir, "../../..", "agents"),
  }),
);
console.log(`[worker] listening for jobs on ${redactUrl(env.DATABASE_URL)}`);

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] ${signal}: finishing active jobs…`);
  // Graceful stop waits for running handlers; unfinished jobs are retried by pg-boss after expiry.
  await queue.stop();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
