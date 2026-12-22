import { z } from "zod";
import { AppError } from "../errors.ts";

const postgresUrl = z
  .url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// or postgresql:// URL" })
  .describe("PostgreSQL connection string");

/** An empty value (as copied from .env.example) counts as not set. */
const optionalSecret = z
  .string()
  .optional()
  .transform((v) => v || undefined);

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
  // Provider keys are optional so the app boots without them; using a model whose key is missing is CONFIG_INVALID.
  GROQ_API_KEY: optionalSecret,
  GROQ_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://api.groq.com/openai/v1"),
  OPENROUTER_API_KEY: optionalSecret,
  OPENROUTER_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://openrouter.ai/api/v1"),
  TOKENROUTER_API_KEY: optionalSecret,
  TOKENROUTER_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://api.tokenrouter.com/v1"),
  MODEL_CHAT_DEFAULT: z.string().default("groq:openai/gpt-oss-120b"),
  MODEL_CHAT_FAST: z.string().default("groq:openai/gpt-oss-20b"),
  MODEL_EMBED_DEFAULT: z.string().default("local:Xenova/bge-small-en-v1.5"),
  BLOB_DIR: z.string().min(1).default("./data/blobs"),
  // Optional: the product still runs when Langfuse is unset or down. Tracing export is skipped without both keys.
  LANGFUSE_PUBLIC_KEY: optionalSecret,
  LANGFUSE_SECRET_KEY: optionalSecret,
  LANGFUSE_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://cloud.langfuse.com"),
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
