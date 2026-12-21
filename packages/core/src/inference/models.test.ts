import { describe, expect, test } from "bun:test";
import { createModels } from "./models.ts";

const models = createModels({
  OPENAI_API_KEY: "sk-test",
  MODEL_CHAT_DEFAULT: "openai:gpt-6.3-astra",
  MODEL_CHAT_FAST: "openai:gpt-5.4-mini",
  MODEL_EMBED_DEFAULT: "openai:text-embedding-3-small",
});

describe("model registry", () => {
  test("resolves aliases to concrete ids and passes concrete ids through", () => {
    expect(models.resolveChatId("chat-default")).toBe("openai:gpt-6.3-astra");
    expect(models.resolveChatId("chat-fast")).toBe("openai:gpt-5.4-mini");
    expect(models.resolveChatId("openai:gpt-5.5")).toBe("openai:gpt-5.5");
  });

  test("rejects unknown providers and malformed ids", () => {
    for (const id of ["anthropic:claude", "gpt-5", "openai:", "chat-unknown"]) {
      expect(() => models.resolveChatId(id)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    }
  });

  test("builds models without calling the network", () => {
    const { modelId, model } = models.chat("chat-default");
    expect(modelId).toBe("openai:gpt-6.3-astra");
    expect(typeof model === "object" && model.modelId).toBe("gpt-6.3-astra");
  });
});
