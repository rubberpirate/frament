import { PgBoss } from "pg-boss";
import type { z } from "zod";
import { logger } from "../observability/logger.ts";

export type JobOptions = { retryLimit: number; expireInSeconds: number };

const DEFAULTS: JobOptions = { retryLimit: 3, expireInSeconds: 600 };

export type JobQueue = ReturnType<typeof createJobQueue>;

/**
 * Durable background jobs stored in Postgres (pg-boss), so queued work survives restarts. Each layer defines its
 * own typed jobs with `define`; payloads are Zod-validated on send and again on receipt.
 */
export function createJobQueue(databaseUrl: string) {
  const boss = new PgBoss({ connectionString: databaseUrl, schema: "pgboss" });
  // Without a listener an emitted 'error' would crash the process; pg-boss retries internally.
  boss.on("error", (error) => logger.error({ err: error.message }, "job queue error"));
  let started: Promise<unknown> | undefined;
  const start = () => {
    started ??= boss.start();
    return started;
  };

  return {
    start,
    stop: () => boss.stop({ graceful: true }),

    define<T>(name: string, schema: z.ZodType<T>, options: Partial<JobOptions> = {}) {
      const { retryLimit, expireInSeconds } = { ...DEFAULTS, ...options };
      let ready: Promise<void> | undefined;
      const ensureQueue = async () => {
        await start();
        ready ??= (async () => {
          // Jobs that exhaust their retries land here, where admins can inspect them.
          await boss.createQueue(`${name}.dead`);
          await boss.createQueue(name, {
            retryLimit,
            retryBackoff: true,
            expireInSeconds,
            deadLetter: `${name}.dead`,
          });
        })();
        return ready;
      };

      return {
        name,
        async send(data: T, opts: { singletonKey?: string } = {}): Promise<string | null> {
          await ensureQueue();
          return boss.send(name, schema.parse(data) as object, opts);
        },
        async work(handler: (data: T) => Promise<void>): Promise<string> {
          await ensureQueue();
          return boss.work<unknown>(name, async (jobs) => {
            for (const job of jobs) await handler(schema.parse(job.data));
          });
        },
      };
    },
  };
}
