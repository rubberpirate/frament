import { checkReady, loadEnv, MIGRATION_COUNT } from "@repo/core";
import { server } from "@/lib/server";

/** Readiness: DB, migrations at head, a model provider key, and a fresh worker heartbeat. */
export async function GET() {
  const env = loadEnv();
  const report = await checkReady(server.db, {
    expectedMigrations: MIGRATION_COUNT,
    providerKey: Boolean(env.GROQ_API_KEY || env.OPENROUTER_API_KEY || env.TOKENROUTER_API_KEY),
  });
  return Response.json(report, { status: report.status === "ok" ? 200 : 503 });
}
