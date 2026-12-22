import { createCapabilityCatalog, defineEvalJob, defineSummarizeJob } from "@repo/capabilities";
import {
  createAuth,
  createDb,
  createFsBlobStore,
  createJobQueue,
  createModels,
  defineIngestJob,
  knowledgeRepo,
  loadEnv,
  retrieve,
  startTelemetry,
} from "@repo/core";

function init() {
  const env = loadEnv();
  void startTelemetry(env);
  const { db, pool } = createDb(env.DATABASE_URL);
  const auth = createAuth({ db, secret: env.BETTER_AUTH_SECRET, baseURL: env.APP_URL });
  const models = createModels(env);
  const embedder = models.embedder();
  const queue = createJobQueue(env.DATABASE_URL);
  return {
    env,
    db,
    pool,
    auth,
    models,
    embedder,
    jobs: {
      summarize: defineSummarizeJob(queue),
      eval: defineEvalJob(queue),
      ingest: defineIngestJob(queue),
    },
  };
}

// Next dev re-evaluates modules on every edit; caching on globalThis avoids leaking a new DB pool each time.
const cache = globalThis as unknown as { __server?: ReturnType<typeof init> };
cache.__server ??= init();
const { embedder, ...infra } = cache.__server;

// The catalog is rebuilt on every reload (it is cheap) so a new tool or skill version is live without a restart.
export const server = {
  ...infra,
  catalog: createCapabilityCatalog({
    db: infra.db,
    search: (ctx, input) => retrieve(infra.db, ctx, embedder, input),
    studio: {
      collections: (ctx) =>
        knowledgeRepo(
          { db: infra.db, blobs: createFsBlobStore(infra.env.BLOB_DIR), embedder },
          ctx,
        ).listCollections(),
    },
  }),
};
