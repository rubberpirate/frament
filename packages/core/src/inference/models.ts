import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { AppError } from "../errors.ts";
import { createLocalEmbedder, type Embedder } from "./embeddings.ts";

export type ModelEnv = {
  TOKENROUTER_BASE_URL: string;
  TOKENROUTER_API_KEY?: string | undefined;
  MODEL_CHAT_DEFAULT: string;
  MODEL_CHAT_FAST: string;
  MODEL_EMBED_DEFAULT: string;
};

/** Chat providers we can serve. Each is an OpenAI-compatible endpoint; adding one is one more entry in `createModels`. */
export const PROVIDERS = ["tokenrouter"] as const;

export type Models = ReturnType<typeof createModels>;

/** "provider:model" → parts. Splits on the first ":" only, since router model ids may contain ":" (e.g. "x:free"). */
function parseId(id: string): { provider: string; model: string } | null {
  const i = id.indexOf(":");
  if (i <= 0 || i === id.length - 1) return null;
  return { provider: id.slice(0, i), model: id.slice(i + 1) };
}

export function createModels(env: ModelEnv) {
  // TokenRouter routes many vendors' models; not all support the Responses API, so use Chat Completions.
  const tokenrouter = createOpenAI({
    name: "tokenrouter",
    baseURL: env.TOKENROUTER_BASE_URL,
    apiKey: env.TOKENROUTER_API_KEY,
  });
  let embedder: Embedder | undefined;
  const aliases: Record<string, string> = {
    "chat-default": env.MODEL_CHAT_DEFAULT,
    "chat-fast": env.MODEL_CHAT_FAST,
  };

  function resolve(id: string) {
    const parts = parseId(id);
    if (!parts || !PROVIDERS.some((p) => p === parts.provider)) {
      throw new AppError("VALIDATION_FAILED", `Unknown model "${id}"`);
    }
    return parts;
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
      return { modelId, model: tokenrouter.chat(resolve(modelId).model) };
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
