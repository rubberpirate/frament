import { describe, expect, test } from "bun:test";
import { AppError, type RequestContext } from "@repo/core";
import type { ToolSet } from "ai";
import { z } from "zod";
import { defineTool, type ToolContext } from "../catalog/catalog.ts";
import { buildToolSet } from "./guarded.ts";

const visitor: RequestContext = {
  principal: { kind: "visitor", visitorId: "v1", orgId: "org1" },
  requestId: "r1",
};
const admin: RequestContext = {
  principal: { kind: "user", userId: "u1", orgId: "org1", role: "admin" },
  requestId: "r1",
};

const tc = (ctx: RequestContext, abortSignal = new AbortController().signal): ToolContext => ({
  ctx,
  runId: "run1",
  conversationId: null,
  channel: "public",
  abortSignal,
  knowledge: { documentVersionIds: [], topK: 6 },
});

const echo = defineTool({
  id: "test.echo",
  version: 1,
  description: "Echo",
  input: z.object({ text: z.string() }),
  sideEffect: "none",
  execute: async ({ text }) => text,
});
const publish = defineTool({
  id: "studio.publish",
  version: 1,
  description: "Publish",
  input: z.object({}),
  sideEffect: "write",
  requiredAction: "releases:manage",
  execute: async () => "published",
});
const slow = defineTool({
  id: "test.slow",
  version: 1,
  description: "Slow",
  input: z.object({}),
  sideEffect: "none",
  timeoutMs: 20,
  execute: () => new Promise((resolve) => setTimeout(resolve, 1000)),
});
const broken = defineTool({
  id: "test.broken",
  version: 1,
  description: "Broken",
  input: z.object({ kind: z.enum(["app", "raw"]) }),
  sideEffect: "none",
  execute: async ({ kind }) => {
    if (kind === "app") throw new AppError("NOT_FOUND", "Lead not found");
    throw new Error("connection string postgres://secret@db");
  },
});

function call(tools: ToolSet, name: string, input: unknown) {
  const execute = tools[name]?.execute;
  if (!execute) throw new Error(`tool ${name} missing`);
  return execute(input, { toolCallId: "c1", messages: [], context: undefined });
}

describe("buildToolSet", () => {
  test("hides tools the caller lacks permission for", () => {
    expect(Object.keys(buildToolSet([echo, publish], tc(visitor), { maxToolCallsPerTurn: 5 }))).toEqual([
      "test_echo",
    ]);
    expect(Object.keys(buildToolSet([echo, publish], tc(admin), { maxToolCallsPerTurn: 5 }))).toEqual([
      "test_echo",
      "studio_publish",
    ]);
  });

  test("wraps results and enforces the per-turn call budget", async () => {
    const tools = buildToolSet([echo], tc(visitor), { maxToolCallsPerTurn: 1 });
    expect(await call(tools, "test_echo", { text: "hi" })).toEqual({ ok: true, data: "hi" });
    expect(await call(tools, "test_echo", { text: "again" })).toMatchObject({
      ok: false,
      error: { code: "TOOL_BUDGET_EXCEEDED" },
    });
  });

  test("times out slow tools", async () => {
    const tools = buildToolSet([slow], tc(visitor), { maxToolCallsPerTurn: 5 });
    expect(await call(tools, "test_slow", {})).toMatchObject({ ok: false, error: { code: "TOOL_TIMEOUT" } });
  });

  test("stops when the turn is aborted", async () => {
    const controller = new AbortController();
    const tools = buildToolSet([slow], tc(visitor, controller.signal), { maxToolCallsPerTurn: 5 });
    const pending = call(tools, "test_slow", {});
    controller.abort();
    expect(await pending).toMatchObject({ ok: false, error: { code: "ABORTED" } });
  });

  test("passes AppError messages through but hides unexpected error details", async () => {
    const tools = buildToolSet([broken], tc(visitor), { maxToolCallsPerTurn: 5 });
    expect(await call(tools, "test_broken", { kind: "app" })).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Lead not found" },
    });
    const raw = await call(tools, "test_broken", { kind: "raw" });
    expect(raw).toEqual({
      ok: false,
      error: { code: "TOOL_FAILED", message: "The tool failed unexpectedly." },
    });
  });
});
