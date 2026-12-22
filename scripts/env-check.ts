import { isAppError, loadEnv, redactUrl } from "@repo/core";

try {
  const env = loadEnv();
  console.log("Environment OK:");
  console.log(`  NODE_ENV     = ${env.NODE_ENV}`);
  console.log(`  LOG_LEVEL    = ${env.LOG_LEVEL}`);
  console.log(`  APP_URL      = ${env.APP_URL}`);
  console.log(`  DATABASE_URL = ${redactUrl(env.DATABASE_URL)}`);
  console.log(
    `  LANGFUSE     = ${env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY ? "configured" : "not set"}`,
  );
} catch (error) {
  if (!isAppError(error)) throw error;
  console.error(`[${error.code}] ${error.message}`);
  process.exit(1);
}
