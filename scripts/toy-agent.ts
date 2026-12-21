// Smoke test against the real model provider: runs a one-tool agent in the seeded Orbitly org and prints the
// persisted run and tool_call rows. Usage: bun run toy-agent "Is Orbitly Trace up right now?"
import { createDb, createModels, loadEnv, type RequestContext } from "@repo/core";
import { organization } from "@repo/core/schema";
import { createCatalog, defineTool, parseAgentConfig, runAgent, runsRepo } from "@repo/harness";
import { eq } from "drizzle-orm";
import { z } from "zod";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const models = createModels(env);

const [org] = await db.select().from(organization).where(eq(organization.slug, "orbitly"));
if (!org) throw new Error("Orbitly org not found; run `bun run seed` first");
const ctx: RequestContext = {
  principal: { kind: "user", userId: "toy-agent", orgId: org.id, role: "admin" },
  requestId: crypto.randomUUID(),
};

const status = defineTool({
  id: "orbitly.status",
  version: 1,
  description: "Current status of an Orbitly product",
  input: z.object({ product: z.enum(["monitor", "trace", "guard"]) }),
  sideEffect: "none",
  execute: async ({ product }) => ({ product, status: "operational", p95LatencyMs: 180 }),
});
const config = parseAgentConfig({
  schemaVersion: 1,
  name: "Toy status agent",
  audience: "internal",
  instructions:
    "You answer questions about Orbitly product status. Use the status tool, then answer in one sentence.",
  tools: [{ id: "orbitly.status", version: 1 }],
});

const run = await runAgent({
  db,
  ctx,
  model: models.chat(config.model.id),
  config,
  capabilities: createCatalog({ tools: [status], skills: [] }).resolve(config),
  channel: "internal",
  agentVersionId: null,
  conversationId: null,
  state: null,
  history: [],
  userText: process.argv[2] ?? "Is Orbitly Trace up right now?",
  knowledgeVersionIds: [],
});

for await (const chunk of run.result.textStream) process.stdout.write(chunk);
console.log(`\n\nrun finished: ${await run.done}`);
const row = await runsRepo(db, ctx).get(run.runId);
console.log(JSON.stringify(row, null, 2));
await pool.end();
