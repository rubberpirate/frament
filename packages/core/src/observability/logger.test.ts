import { expect, test } from "bun:test";
import { Writable } from "node:stream";
import pino from "pino";

test("pino redacts contact fields and authorization headers", async () => {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(String(chunk));
      cb();
    },
  });
  const log = pino(
    {
      redact: {
        paths: ["email", "req.headers.authorization"],
        censor: "[REDACTED]",
      },
    },
    stream,
  );
  log.info({ email: "jane@acme.com", req: { headers: { authorization: "Bearer secret" } } }, "saved");
  await new Promise((resolve) => setImmediate(resolve));
  const line = chunks.join("");
  expect(line).toContain("[REDACTED]");
  expect(line).not.toContain("jane@acme.com");
  expect(line).not.toContain("Bearer secret");
});
