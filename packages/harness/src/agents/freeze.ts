import { createHash } from "node:crypto";
import { z } from "zod";
import type { Catalog } from "../catalog/catalog.ts";
import { type AgentConfig, parseAgentConfig } from "../config/agent-config.ts";

/** Bumped when the runtime's interpretation of a frozen config changes; stored with every version. */
export const HARNESS_VERSION = "1";

export const ResolvedVersion = z.object({
  modelId: z.string(),
  tools: z.array(z.string()),
  skills: z.array(z.string()),
  knowledgeVersionIds: z.array(z.string()),
});
export type ResolvedVersion = z.infer<typeof ResolvedVersion>;

export type FrozenVersion = {
  config: AgentConfig;
  resolved: ResolvedVersion;
  configHash: string;
  harnessVersion: string;
};

export type FreezeDeps = {
  catalog: Catalog;
  resolveModelId: (id: string) => string;
  /** Collection slugs → ids of the latest ready document versions right now. */
  readyVersionIds: (collectionSlugs: string[]) => Promise<string[]>;
};

/**
 * Validates a draft and pins everything it depends on, so a version behaves the same forever: alias → concrete
 * model id, skills → their tools, collections → exact document versions. Unknown capabilities are rejected.
 */
export async function freezeAgentConfig(draft: unknown, deps: FreezeDeps): Promise<FrozenVersion> {
  const config = parseAgentConfig(draft);
  const capabilities = deps.catalog.resolve(config);
  const resolved: ResolvedVersion = {
    modelId: deps.resolveModelId(config.model.id),
    tools: capabilities.tools.map((t) => `${t.id}@${t.version}`).sort(),
    skills: capabilities.skills.map((s) => `${s.id}@${s.version}`).sort(),
    knowledgeVersionIds: (await deps.readyVersionIds(config.knowledge.collectionIds)).sort(),
  };
  return {
    config,
    resolved,
    configHash: hashJson({ config, resolved, harnessVersion: HARNESS_VERSION }),
    harnessVersion: HARNESS_VERSION,
  };
}

/** SHA-256 of JSON with sorted keys, so the same content always hashes the same regardless of key order. */
export function hashJson(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
