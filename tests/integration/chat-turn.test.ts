import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isAppError, type RequestContext } from "@repo/core";
import {
  agentsRepo,
  chatTurn,
  conversationsRepo,
  createCatalog,
  freezeAgentConfig,
  type RunStatus,
  runsRepo,
} from "@repo/harness";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { adminCtx, createTestOrgs, db, publishForTest } from "./helpers.ts";

const orgs = await createTestOrgs(1);
const orgId = orgs.ids[0] ?? "";
const visitor: RequestContext = { principal: { kind: "visitor", visitorId: "v", orgId }, requestId: "t" };
const catalog = createCatalog({ tools: [], skills: [] });

const model = new MockLanguageModelV4({
  doStream: async () => ({
    stream: simulateReadableStream({
      chunks: [
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", delta: "Hello from the live version." },
        { type: "text-end", id: "t1" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: undefined },
          usage: {
            inputTokens: { total: 3, noCache: 3, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 2, text: 2, reasoning: undefined },
          },
        },
      ],
    }),
  }),
});

let agentId = "";
beforeAll(async () => {
  const repo = agentsRepo(db, adminCtx(orgId));
  const draft = { schemaVersion: 1, name: "Support", audience: "public", instructions: "Help." };
  agentId = await repo.saveDraft("support", draft);
  const frozen = await freezeAgentConfig(draft, {
    catalog,
    resolveModelId: (id) => id,
    readyVersionIds: async () => [],
  });
  await publishForTest(adminCtx(orgId), agentId, frozen);
});
afterAll(() => orgs.cleanup());

async function drain(stream: ReadableStream<unknown>) {
  const reader = stream.getReader();
  while (!(await reader.read()).done) {}
}

describe("chatTurn", () => {
  test("streams the answer, stores both messages and the run, then runs post-turn work", async () => {
    const conversationId = crypto.randomUUID();
    let settled: { runId: string; status: RunStatus } | undefined;
    const { runId, stream } = await chatTurn({
      db,
      ctx: visitor,
      catalog,
      chatModel: (modelId) => ({ modelId, model }),
      agentId,
      channel: "public",
      conversationId,
      message: { id: "m1", text: "Hi" },
      onSettled: async (turn) => {
        settled = turn;
      },
    });
    await drain(stream);
    await Bun.sleep(50);

    const messages = await conversationsRepo(db, visitor).messages(conversationId);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(JSON.stringify(messages[1]?.parts)).toContain("Hello from the live version.");
    expect((await runsRepo(db, visitor).get(runId))?.status).toBe("succeeded");
    expect(settled).toMatchObject({ runId, status: "succeeded" });
  });

  test("a resent message id is rejected before any model call", async () => {
    const conversationId = crypto.randomUUID();
    const turn = (id: string) =>
      chatTurn({
        db,
        ctx: visitor,
        catalog,
        chatModel: (modelId) => ({ modelId, model }),
        agentId,
        channel: "public",
        conversationId,
        message: { id, text: "Hi" },
      });
    await drain((await turn("same")).stream);
    const calls = model.doStreamCalls.length;
    const error = await turn("same").catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("CONFLICT");
    expect(model.doStreamCalls.length).toBe(calls);
  });

  test("retrying an unanswered user message continues the turn without storing it twice", async () => {
    const conversationId = crypto.randomUUID();
    const conversations = conversationsRepo(db, visitor);
    await conversations.open({
      id: conversationId,
      agentId,
      agentVersionId: null,
      channel: "public",
    });
    await conversations.addUserMessage(conversationId, {
      uiId: "stored",
      parts: [{ type: "text", text: "Hi" }],
    });
    const { stream } = await chatTurn({
      db,
      ctx: visitor,
      catalog,
      chatModel: (modelId) => ({ modelId, model }),
      agentId,
      channel: "public",
      conversationId,
      message: { id: "retry", text: "Hi" },
    });
    await drain(stream);
    const messages = await conversations.messages(conversationId);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(messages[0]?.id).toBe("stored");
  });

  test("the run survives a client that disconnects mid-stream", async () => {
    const conversationId = crypto.randomUUID();
    const { runId, stream } = await chatTurn({
      db,
      ctx: visitor,
      catalog,
      chatModel: (modelId) => ({ modelId, model }),
      agentId,
      channel: "public",
      conversationId,
      message: { id: "m1", text: "Hi" },
    });
    await stream.cancel();
    await Bun.sleep(100);
    expect((await runsRepo(db, visitor).get(runId))?.status).toBe("succeeded");
    const messages = await conversationsRepo(db, visitor).messages(conversationId);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });
});
