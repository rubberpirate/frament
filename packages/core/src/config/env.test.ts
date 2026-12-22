import { describe, expect, test } from "bun:test";
import { AppError } from "../errors.ts";
import { loadEnv, redactUrl } from "./env.ts";

const valid = {
  DATABASE_URL: "postgres://app:s3cret@localhost:5432/app",
  BETTER_AUTH_SECRET: "x".repeat(32),
  SECRETS_MASTER_KEY: Buffer.alloc(32, 1).toString("base64"),
};

describe("loadEnv", () => {
  test("applies defaults for optional variables", () => {
    expect(loadEnv(valid)).toEqual({
      NODE_ENV: "development",
      LOG_LEVEL: "info",
      APP_URL: "http://localhost:3000",
      MODEL_CHAT_DEFAULT: "groq:openai/gpt-oss-120b",
      MODEL_CHAT_FAST: "groq:openai/gpt-oss-20b",
      MODEL_EMBED_DEFAULT: "local:Xenova/bge-small-en-v1.5",
      BLOB_DIR: "./data/blobs",
      TOKENROUTER_BASE_URL: "https://api.tokenrouter.com/v1",
      TOKENROUTER_API_KEY: undefined,
      GROQ_BASE_URL: "https://api.groq.com/openai/v1",
      GROQ_API_KEY: undefined,
      OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
      OPENROUTER_API_KEY: undefined,
      LANGFUSE_PUBLIC_KEY: undefined,
      LANGFUSE_SECRET_KEY: undefined,
      LANGFUSE_BASE_URL: "https://cloud.langfuse.com",
      ...valid,
    });
  });

  test("fails with CONFIG_INVALID and names every missing or invalid variable", () => {
    try {
      loadEnv({ LOG_LEVEL: "loud" });
      throw new Error("expected loadEnv to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.code).toBe("CONFIG_INVALID");
      expect(appError.message).toContain("DATABASE_URL: is required");
      expect(appError.message).toContain("LOG_LEVEL");
    }
  });

  test("treats an empty TOKENROUTER_API_KEY (as copied from .env.example) as not set", () => {
    expect(loadEnv({ ...valid, TOKENROUTER_API_KEY: "" }).TOKENROUTER_API_KEY).toBeUndefined();
  });

  test("rejects a master key that is not 32 bytes", () => {
    expect(() => loadEnv({ ...valid, SECRETS_MASTER_KEY: "c2hvcnQ=" })).toThrow(
      "SECRETS_MASTER_KEY: must be 32 bytes",
    );
  });

  test("rejects non-postgres database URLs", () => {
    expect(() => loadEnv({ ...valid, DATABASE_URL: "mysql://localhost/app" })).toThrow(
      "DATABASE_URL: must be a postgres:// or postgresql:// URL",
    );
  });

  test("never includes variable values in the error message", () => {
    const secret = "mysql://user:super-secret-password@localhost/app";
    expect(() => loadEnv({ ...valid, DATABASE_URL: secret })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("super-secret-password") }),
    );
  });
});

describe("redactUrl", () => {
  test("masks the password and keeps the rest", () => {
    expect(redactUrl(valid.DATABASE_URL)).toBe("postgres://app:***@localhost:5432/app");
  });

  test("does not echo unparseable input", () => {
    expect(redactUrl("not a url with p4ss")).toBe("[unparseable url]");
  });
});
