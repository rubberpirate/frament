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
  beatWorker,
  createDb,
  createFsBlobStore,
  createJobQueue,
  createModels,
  defineIngestJob,
  handleIngest,
  loadEnv,
  logger,
  redactUrl,
  retrieve,
  shutdownTelemetry,
  startTelemetry,
} from "@repo/core";
import { interruptStaleRuns } from "@repo/harness";

const env = loadEnv();
await startTelemetry(env);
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
await beatWorker(db);
const recovered = await interruptStaleRuns(db);
if (recovered > 0) logger.info({ recovered }, "marked stale runs interrupted");
const timers = [
  setInterval(() => {
    void beatWorker(db).catch((error: unknown) =>
      logger.warn(
        { err: error instanceof Error ? error.message : "heartbeat failed" },
        "worker heartbeat failed",
      ),
    );
  }, 15_000),
  setInterval(() => {
    void interruptStaleRuns(db)
      .then((n) => {
        if (n > 0) logger.info({ recovered: n }, "marked stale runs interrupted");
      })
      .catch((error: unknown) =>
        logger.warn(
          { err: error instanceof Error ? error.message : "recover failed" },
          "run recovery failed",
        ),
      );
  }, 30_000),
];
logger.info({ db: redactUrl(env.DATABASE_URL) }, "worker listening for jobs");

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "finishing active jobs");
  // Graceful stop waits for running handlers; unfinished jobs are retried by pg-boss after expiry.
  for (const timer of timers) clearInterval(timer);
  await queue.stop();
  await shutdownTelemetry();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
