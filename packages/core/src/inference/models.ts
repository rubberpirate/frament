import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { AppError } from "../errors.ts";
import { createLocalEmbedder, type Embedder } from "./embeddings.ts";
import { type Route, withFallback } from "./fallback.ts";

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

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export function createModels(env: ModelEnv) {
  // Each provider may have several comma-separated keys; they are tried in order when one is rate-limited.
  const endpoints: Record<Provider, { baseURL: string; apiKeys: string[]; keyVar: string }> = {
    groq: { baseURL: env.GROQ_BASE_URL, apiKeys: list(env.GROQ_API_KEY), keyVar: "GROQ_API_KEY" },
    openrouter: {
      baseURL: env.OPENROUTER_BASE_URL,
      apiKeys: list(env.OPENROUTER_API_KEY),
      keyVar: "OPENROUTER_API_KEY",
    },
    tokenrouter: {
      baseURL: env.TOKENROUTER_BASE_URL,
      apiKeys: list(env.TOKENROUTER_API_KEY),
      keyVar: "TOKENROUTER_API_KEY",
    },
  };
  const cooldown = new Map<string, number>();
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

  /**
   * Alias → concrete id: one "provider:model" or a comma-separated fallback chain of them. Frozen agent
   * versions store this concrete id, so env changes can't alter them.
   */
  function resolveChatId(id: string): string {
    const resolved = aliases[id] ?? id;
    const chain = list(resolved);
    if (chain.length === 0) throw new AppError("VALIDATION_FAILED", `Unknown model "${id}"`);
    chain.forEach(resolve);
    return chain.join(",");
  }

  return {
    resolveChatId,
    chat(id: string): { modelId: string; model: LanguageModel } {
      const modelId = resolveChatId(id);
      const entries = list(modelId).map(resolve);
      // A chain entry whose provider has no key is skipped; the chain only fails if nothing is left.
      const routes: Route[] = entries.flatMap(({ provider, model }) => {
        const endpoint = endpoints[provider];
        // Chat Completions rather than the Responses API: it is what every OpenAI-compatible router supports.
        return endpoint.apiKeys.map((apiKey, i) => ({
          key: `${provider}#${i}:${model}`,
          model: createOpenAI({ name: provider, baseURL: endpoint.baseURL, apiKey }).chat(model),
        }));
      });
      if (routes.length === 0) {
        const missing = [...new Set(entries.map((e) => endpoints[e.provider].keyVar))].join(", ");
        throw new AppError("CONFIG_INVALID", `${missing} is not set`);
      }
      return { modelId, model: withFallback(routes, cooldown) };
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
