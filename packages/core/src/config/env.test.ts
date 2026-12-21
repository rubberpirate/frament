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
      MODEL_CHAT_DEFAULT: "openai:gpt-6.3-astra",
      MODEL_CHAT_FAST: "openai:gpt-5.4-mini",
      MODEL_EMBED_DEFAULT: "openai:text-embedding-3-small",
      OPENAI_API_KEY: undefined,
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

  test("treats an empty OPENAI_API_KEY (as copied from .env.example) as not set", () => {
    expect(loadEnv({ ...valid, OPENAI_API_KEY: "" }).OPENAI_API_KEY).toBeUndefined();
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
