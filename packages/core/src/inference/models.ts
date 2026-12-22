import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { AppError } from "../errors.ts";
import { createLocalEmbedder, type Embedder } from "./embeddings.ts";

export type ModelEnv = {
  GROQ_API_KEY?: string | undefined;
  GROQ_BASE_URL: string;
  OPENROUTER_API_KEY?: string | undefined;
  OPENROUTER_BASE_URL: string;
  TOKENROUTER_API_KEY?: string | undefined;
  TOKENROUTER_BASE_URL: string;
  MODEL_CHAT_DEFAULT: string;
  MODEL_CHAT_FAST: string;
  MODEL_EMBED_DEFAULT: string;
};

/** Chat providers we can serve. Each is an OpenAI-compatible endpoint; adding one is one more entry below. */
export const PROVIDERS = ["groq", "openrouter", "tokenrouter"] as const;
type Provider = (typeof PROVIDERS)[number];

export type Models = ReturnType<typeof createModels>;

/** "provider:model" → parts. Splits on the first ":" only, since router model ids may contain ":" (e.g. "x:free"). */
function parseId(id: string): { provider: string; model: string } | null {
  const i = id.indexOf(":");
  if (i <= 0 || i === id.length - 1) return null;
  return { provider: id.slice(0, i), model: id.slice(i + 1) };
}

export function createModels(env: ModelEnv) {
  const endpoints: Record<Provider, { baseURL: string; apiKey: string | undefined; keyVar: string }> = {
    groq: { baseURL: env.GROQ_BASE_URL, apiKey: env.GROQ_API_KEY, keyVar: "GROQ_API_KEY" },
    openrouter: {
      baseURL: env.OPENROUTER_BASE_URL,
      apiKey: env.OPENROUTER_API_KEY,
      keyVar: "OPENROUTER_API_KEY",
    },
    tokenrouter: {
      baseURL: env.TOKENROUTER_BASE_URL,
      apiKey: env.TOKENROUTER_API_KEY,
      keyVar: "TOKENROUTER_API_KEY",
    },
  };
  let embedder: Embedder | undefined;
  const aliases: Record<string, string> = {
    "chat-default": env.MODEL_CHAT_DEFAULT,
    "chat-fast": env.MODEL_CHAT_FAST,
  };

  function resolve(id: string): { provider: Provider; model: string } {
    const parts = parseId(id);
    const provider = PROVIDERS.find((p) => p === parts?.provider);
    if (!parts || !provider) throw new AppError("VALIDATION_FAILED", `Unknown model "${id}"`);
    return { provider, model: parts.model };
  }

  /** Alias → concrete "provider:model" id. Frozen agent versions store the concrete id, so env changes can't alter them. */
  function resolveChatId(id: string): string {
    const resolved = aliases[id] ?? id;
    resolve(resolved);
    return resolved;
  }

  return {
    resolveChatId,
    chat(id: string): { modelId: string; model: LanguageModel } {
      const modelId = resolveChatId(id);
      const { provider, model } = resolve(modelId);
      const endpoint = endpoints[provider];
      if (!endpoint.apiKey) throw new AppError("CONFIG_INVALID", `${endpoint.keyVar} is not set`);
      // Chat Completions rather than the Responses API: it is what every OpenAI-compatible router supports.
      const client = createOpenAI({ name: provider, baseURL: endpoint.baseURL, apiKey: endpoint.apiKey });
      return { modelId, model: client.chat(model) };
    },
    embedder(): Embedder {
      const parts = parseId(env.MODEL_EMBED_DEFAULT);
      if (parts?.provider !== "local") {
        throw new AppError(
          "CONFIG_INVALID",
          `MODEL_EMBED_DEFAULT must be "local:<model>", got "${env.MODEL_EMBED_DEFAULT}"`,
        );
      }
      embedder ??= createLocalEmbedder(parts.model);
      return embedder;
    },
  };
}
