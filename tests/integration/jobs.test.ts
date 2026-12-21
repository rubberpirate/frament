import { afterAll, expect, test } from "bun:test";
import { createJobQueue } from "@repo/core";
import { z } from "zod";
import { env } from "./helpers.ts";

const queue = createJobQueue(env.DATABASE_URL);
afterAll(() => queue.stop());

test("delivers validated payloads, retries failures, and rejects invalid payloads on send", async () => {
  const job = queue.define(`test.echo.${crypto.randomUUID().slice(0, 8)}`, z.object({ n: z.number() }), {
    retryLimit: 1,
  });
  const attempts: number[] = [];
  const done = new Promise<void>((resolve) => {
    job.work(async ({ n }) => {
      attempts.push(n);
      if (attempts.length === 1) throw new Error("transient failure");
      resolve();
    });
  });

  expect(await job.send({ n: 7 })).toBeString();
  await done;
  expect(attempts).toEqual([7, 7]);
  // @ts-expect-error wrong payload type on purpose
  await expect(job.send({ n: "seven" })).rejects.toThrow();
}, 60_000);
