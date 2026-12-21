import { createOpenAI } from "@ai-sdk/openai";
import { createProviderRegistry, type EmbeddingModel, type LanguageModel } from "ai";
import { AppError } from "../errors.ts";

export type ModelEnv = {
  OPENAI_API_KEY?: string | undefined;
  MODEL_CHAT_DEFAULT: string;
  MODEL_CHAT_FAST: string;
  MODEL_EMBED_DEFAULT: string;
};

/** Providers we can serve. A self-hosted OpenAI-compatible server (vLLM, LiteLLM) would be one more entry here. */
export const PROVIDERS = ["openai"] as const;

export type Models = ReturnType<typeof createModels>;

export function createModels(env: ModelEnv) {
  const registry = createProviderRegistry({ openai: createOpenAI({ apiKey: env.OPENAI_API_KEY }) });
  const aliases: Record<string, string> = {
    "chat-default": env.MODEL_CHAT_DEFAULT,
    "chat-fast": env.MODEL_CHAT_FAST,
  };

  /** Alias → concrete "provider:model" id. Frozen agent versions store the concrete id, so env changes can't alter them. */
  function resolveChatId(id: string): string {
    const resolved = aliases[id] ?? id;
    const [provider, model] = resolved.split(":");
    if (!model || !PROVIDERS.some((p) => p === provider)) {
      throw new AppError("VALIDATION_FAILED", `Unknown model "${id}"`);
    }
    return resolved;
  }

  return {
    resolveChatId,
    chat(id: string): { modelId: string; model: LanguageModel } {
      const modelId = resolveChatId(id);
      return { modelId, model: registry.languageModel(modelId as `openai:${string}`) };
    },
    embedding(): EmbeddingModel {
      return registry.embeddingModel(env.MODEL_EMBED_DEFAULT as `openai:${string}`);
    },
  };
}
