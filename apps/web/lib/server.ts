import { createCapabilityCatalog, defineSummarizeJob } from "@repo/capabilities";
import { createAuth, createDb, createJobQueue, createModels, loadEnv, retrieve } from "@repo/core";

function init() {
  const env = loadEnv();
  const { db, pool } = createDb(env.DATABASE_URL);
  const auth = createAuth({ db, secret: env.BETTER_AUTH_SECRET, baseURL: env.APP_URL });
  const models = createModels(env);
  const embedder = models.embedder();
  const catalog = createCapabilityCatalog({ db, search: (ctx, input) => retrieve(db, ctx, embedder, input) });
  const queue = createJobQueue(env.DATABASE_URL);
  return { env, db, pool, auth, models, catalog, jobs: { summarize: defineSummarizeJob(queue) } };
}

// Next dev re-evaluates modules on every edit; caching on globalThis avoids leaking a new DB pool each time.
const cache = globalThis as unknown as { __server?: ReturnType<typeof init> };
cache.__server ??= init();
export const server = cache.__server;
