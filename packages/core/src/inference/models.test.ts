import { describe, expect, test } from "bun:test";
import { createModels } from "./models.ts";

const env = {
  TOKENROUTER_BASE_URL: "https://api.tokenrouter.com/v1",
  TOKENROUTER_API_KEY: "sk-test",
  MODEL_CHAT_DEFAULT: "tokenrouter:deepseek/deepseek-v4.1-flash-1214-free",
  MODEL_CHAT_FAST: "tokenrouter:nvidia/nemotron:free",
  MODEL_EMBED_DEFAULT: "local:Xenova/bge-small-en-v1.5",
};
const models = createModels(env);

describe("model registry", () => {
  test("resolves aliases to concrete ids and passes concrete ids through", () => {
    expect(models.resolveChatId("chat-default")).toBe("tokenrouter:deepseek/deepseek-v4.1-flash-1214-free");
    expect(models.resolveChatId("chat-fast")).toBe("tokenrouter:nvidia/nemotron:free");
    expect(models.resolveChatId("tokenrouter:openai/gpt-6-sol")).toBe("tokenrouter:openai/gpt-6-sol");
  });

  test("rejects unknown providers and malformed ids", () => {
    for (const id of ["openai:gpt-5", "gpt-5", "tokenrouter:", ":x", "chat-unknown"]) {
      expect(() => models.resolveChatId(id)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    }
  });

  test("uses a shared local embedder and rejects remote embedding ids", () => {
    expect(models.embedder().modelId).toBe("local:Xenova/bge-small-en-v1.5");
    expect(models.embedder()).toBe(models.embedder());
    const remote = createModels({ ...env, MODEL_EMBED_DEFAULT: "tokenrouter:openai/text-embedding-3-small" });
    expect(() => remote.embedder()).toThrow(expect.objectContaining({ code: "CONFIG_INVALID" }));
  });

  test("builds models without calling the network, keeping ':' inside model ids", () => {
    const { modelId, model } = models.chat("chat-fast");
    expect(modelId).toBe("tokenrouter:nvidia/nemotron:free");
    expect(typeof model === "object" && model.modelId).toBe("nvidia/nemotron:free");
    expect(typeof model === "object" && model.provider).toStartWith("tokenrouter");
  });
});
