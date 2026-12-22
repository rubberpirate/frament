import { expect, test } from "bun:test";
import { langfuseTraceUrl, startTelemetry, withTraceContext } from "./telemetry.ts";

const env = {
  NODE_ENV: "test" as const,
  LOG_LEVEL: "info" as const,
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgres://app:app@localhost:5432/app",
  BETTER_AUTH_SECRET: "x".repeat(32),
  SECRETS_MASTER_KEY: Buffer.alloc(32, 1).toString("base64"),
  GROQ_BASE_URL: "https://api.groq.com/openai/v1",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  TOKENROUTER_BASE_URL: "https://api.tokenrouter.com/v1",
  MODEL_CHAT_DEFAULT: "groq:openai/gpt-oss-120b",
  MODEL_CHAT_FAST: "groq:openai/gpt-oss-20b",
  MODEL_EMBED_DEFAULT: "local:Xenova/bge-small-en-v1.5",
  BLOB_DIR: "./data/blobs",
  GROQ_API_KEY: undefined,
  OPENROUTER_API_KEY: undefined,
  TOKENROUTER_API_KEY: undefined,
  LANGFUSE_PUBLIC_KEY: undefined,
  LANGFUSE_SECRET_KEY: undefined,
  LANGFUSE_BASE_URL: "https://jp.cloud.langfuse.com",
};

test("startTelemetry is a no-op without Langfuse keys", async () => {
  await startTelemetry(env);
  expect(await withTraceContext({ traceName: "test" }, () => 7)).toBe(7);
});

test("builds a Langfuse trace URL from the configured base", async () => {
  await startTelemetry(env);
  expect(langfuseTraceUrl("abc123")).toBe("https://jp.cloud.langfuse.com/trace/abc123");
});
