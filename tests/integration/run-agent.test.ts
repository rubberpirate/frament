import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  createCatalog,
  defineTool,
  parseAgentConfig,
  type RunAgentInput,
  runAgent,
  runsRepo,
} from "@repo/harness";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};
const finish = (unified: "stop" | "tool-calls") => ({
  type: "finish" as const,
  finishReason: { unified, raw: undefined },
  usage,
});
const toolCallStep = (input: object) => ({
  stream: simulateReadableStream({
    chunks: [
      {
        type: "tool-call" as const,
        toolCallId: "call-1",
        toolName: "crm_lookup",
        input: JSON.stringify(input),
      },
      finish("tool-calls"),
    ],
  }),
});
const textStep = (text: string, chunkDelayInMs?: number) => ({
  stream: simulateReadableStream({
    chunkDelayInMs,
    chunks: [
      { type: "text-start" as const, id: "t1" },
      { type: "text-delta" as const, id: "t1", delta: text },
      { type: "text-end" as const, id: "t1" },
      finish("stop"),
    ],
  }),
});

const lookup = defineTool({
  id: "crm.lookup",
  version: 1,
  description: "Look up a contact",
  input: z.object({ email: z.string() }),
  sideEffect: "none",
  execute: async ({ email }) => ({ found: true, email }),
});
const catalog = createCatalog({ tools: [lookup], skills: [] });
const config = parseAgentConfig({
  schemaVersion: 1,
  name: "Toy",
  audience: "internal",
  instructions: "Be helpful.",
  tools: [{ id: "crm.lookup", version: 1 }],
});

let orgId = "";
let cleanup: () => Promise<unknown>;
beforeAll(async () => {
  const orgs = await createTestOrgs(1);
  orgId = orgs.ids[0] ?? "";
  cleanup = orgs.cleanup;
});
afterAll(() => cleanup());

function start(model: MockLanguageModelV4, overrides: Partial<RunAgentInput> = {}) {
  return runAgent({
    db,
    ctx: adminCtx(orgId),
    model: { modelId: "mock", model },
    config,
    capabilities: catalog.resolve(config),
    channel: "internal",
    agentVersionId: null,
    conversationId: null,
    state: null,
    history: [],
    userText: "Is jane@acme.com a customer?",
    knowledgeVersionIds: [],
    ...overrides,
  });
}

async function settle(run: Awaited<ReturnType<typeof start>>) {
  await Promise.resolve(run.result.consumeStream()).catch(() => {});
  await run.done;
  return runsRepo(db, adminCtx(orgId)).get(run.runId);
}

describe("runAgent", () => {
  test("runs a tool, answers, and persists the run and a masked tool call", async () => {
    const run = await start(
      new MockLanguageModelV4({ doStream: [toolCallStep({ email: "jane@acme.com" }), textStep("Yes.")] }),
    );
    expect(await run.result.text).toBe("Yes.");
    const row = await settle(run);
    expect(row).toMatchObject({ status: "succeeded", stepCount: 2, inputTokens: 20, stoppedBy: "model" });
    expect(row?.latencyMs).toBeGreaterThanOrEqual(0);
    expect(row?.toolCalls).toHaveLength(1);
    expect(row?.toolCalls[0]).toMatchObject({
      toolName: "crm_lookup",
      status: "ok",
      input: { email: "[REDACTED:email]" },
      output: { ok: true, data: { found: true, email: "[REDACTED:email]" } },
    });
  });

  test("stops at maxSteps even if the model keeps calling tools", async () => {
    const limited = { ...config, policies: { ...config.policies, maxSteps: 1 } };
    const run = await start(new MockLanguageModelV4({ doStream: [toolCallStep({ email: "a@b.co" })] }), {
      config: limited,
    });
    expect(await settle(run)).toMatchObject({
      status: "succeeded",
      stepCount: 1,
      stoppedBy: "stop-condition",
    });
  });

  test("the last allowed step runs without tools, so the turn ends with an answer", async () => {
    const limited = { ...config, policies: { ...config.policies, maxSteps: 2 } };
    const model = new MockLanguageModelV4({
      doStream: [toolCallStep({ email: "a@b.co" }), textStep("Here is what I found.")],
    });
    const run = await start(model, { config: limited });
    expect(await settle(run)).toMatchObject({ status: "succeeded", stepCount: 2 });
    expect(model.doStreamCalls[0]?.toolChoice).toEqual({ type: "auto" });
    // Last step drops tools so Groq is not sent tool_choice none, which gpt-oss rejects.
    expect(model.doStreamCalls[1]?.tools ?? []).toEqual([]);
    expect(model.doStreamCalls[1]?.toolChoice?.type ?? "auto").toBe("auto");
  });

  test("records provider failures as failed runs", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new APICallError({
          message: "rate limited",
          url: "x",
          requestBodyValues: {},
          isRetryable: false,
        });
      },
    });
    const run = await start(model);
    expect(await settle(run)).toMatchObject({ status: "failed", errorCode: "PROVIDER_UNAVAILABLE" });
  });

  test("aborts turns that exceed the timeout", async () => {
    // Below the schema minimum on purpose, to keep the test fast.
    const fast = { ...config, policies: { ...config.policies, turnTimeoutMs: 50 } };
    const run = await start(new MockLanguageModelV4({ doStream: [textStep("slow", 500)] }), { config: fast });
    expect(await settle(run)).toMatchObject({ status: "aborted", errorCode: "TIMEOUT" });
  });

  test("rejects callers without chat permission for the agent's audience before creating a run", async () => {
    const visitor = { principal: { kind: "visitor" as const, visitorId: "v", orgId }, requestId: "r" };
    await expect(start(new MockLanguageModelV4(), { ctx: visitor })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
