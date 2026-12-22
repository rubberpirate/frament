import { describe, expect, test } from "bun:test";
import { createModels } from "./models.ts";

const env = {
  GROQ_BASE_URL: "https://api.groq.com/openai/v1",
  GROQ_API_KEY: "gsk-test",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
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
    expect(models.chat("groq:openai/gpt-oss-120b").modelId).toBe("groq:openai/gpt-oss-120b");
  });

  test("fallback chains and multiple keys build one wrapped model; keyless chain entries are skipped", () => {
    const multi = createModels({ ...env, GROQ_API_KEY: "gsk-1, gsk-2" });
    const chain = "groq:openai/gpt-oss-120b,openrouter:z-ai/glm-5.3:free";
    expect(multi.resolveChatId(` ${chain.replace(",", " , ")} `)).toBe(chain);
    expect(multi.chat(chain).modelId).toBe(chain);
    expect(() => multi.resolveChatId("groq:a,openai:b")).toThrow(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
  });

  test("a model whose provider has no API key is a configuration error", () => {
    expect(() => models.chat("openrouter:z-ai/glm-5.3:free")).toThrow(
      expect.objectContaining({ code: "CONFIG_INVALID", message: "OPENROUTER_API_KEY is not set" }),
    );
  });
});
