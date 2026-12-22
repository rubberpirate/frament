import { describe, expect, test } from "bun:test";
import { APICallError, generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { COOLDOWN_MS, withFallback } from "./fallback.ts";

const apiError = (statusCode: number) =>
  new APICallError({
    message: `HTTP ${statusCode}`,
    url: "x",
    requestBodyValues: {},
    statusCode,
    isRetryable: false,
  });

function route(key: string, behaviour: "ok" | number) {
  let calls = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      calls += 1;
      if (behaviour !== "ok") throw apiError(behaviour);
      return {
        content: [{ type: "text", text: `from ${key}` }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
  return { key, model, calls: () => calls };
}

const ask = (model: Parameters<typeof generateText>[0]["model"]) =>
  generateText({ model, prompt: "hi", maxRetries: 0 }).then((r) => r.text);

describe("withFallback", () => {
  test("a rate-limited route falls through to the next one and is skipped while cooling down", async () => {
    let clock = 0;
    const [a, b] = [route("a", 429), route("b", "ok")];
    const model = withFallback([a, b], new Map(), () => clock);
    expect(await ask(model)).toBe("from b");
    expect(await ask(model)).toBe("from b");
    expect(a.calls()).toBe(1);
    clock += COOLDOWN_MS;
    await ask(model);
    expect(a.calls()).toBe(2);
  });

  test("a bad request is not retried elsewhere", async () => {
    const [a, b] = [route("a", 400), route("b", "ok")];
    await expect(ask(withFallback([a, b], new Map()))).rejects.toThrow("HTTP 400");
    expect(b.calls()).toBe(0);
  });

  test("when every route fails, the last error is raised", async () => {
    await expect(ask(withFallback([route("a", 429), route("b", 503)], new Map()))).rejects.toThrow(
      "HTTP 503",
    );
  });
});
