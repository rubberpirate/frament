import { z } from "zod";
import { AppError } from "../errors.ts";

const postgresUrl = z
  .url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// or postgresql:// URL" })
  .describe("PostgreSQL connection string");

export const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  APP_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:3000"),
  DATABASE_URL: postgresUrl,
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "must be at least 32 characters (generate: openssl rand -base64 32)"),
  SECRETS_MASTER_KEY: z
    .string()
    .refine(
      (v) => Buffer.from(v, "base64").length === 32,
      "must be 32 bytes, base64 (openssl rand -base64 32)",
    ),
  // Optional so the app can boot without it; model calls then fail with a handled provider error.
  TOKENROUTER_API_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  TOKENROUTER_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://api.tokenrouter.com/v1"),
  MODEL_CHAT_DEFAULT: z.string().default("tokenrouter:deepseek/deepseek-v4.1-flash-1214-free"),
  MODEL_CHAT_FAST: z.string().default("tokenrouter:deepseek/deepseek-v4.1-flash-1214-free"),
  MODEL_EMBED_DEFAULT: z.string().default("local:Xenova/bge-small-en-v1.5"),
  BLOB_DIR: z.string().min(1).default("./data/blobs"),
});

export type Env = z.infer<typeof EnvSchema>;

/**
 * Validates environment variables once at boot so misconfiguration fails fast with a clear message.
 * The error lists variable names and problems only, never values, because values may be secrets.
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const variable = issue.path.join(".") || "(root)";
    return { variable, problem: source[variable] === undefined ? "is required" : issue.message };
  });
  const lines = problems.map((p) => `  - ${p.variable}: ${p.problem}`).join("\n");
  throw new AppError("CONFIG_INVALID", `Invalid environment configuration:\n${lines}`, { details: problems });
}

/** Hides the password in a connection URL so it can be printed or logged. */
export function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.password) url.password = "***";
    return url.toString();
  } catch {
    return "[unparseable url]";
  }
}
