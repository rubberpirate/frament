import { type Action, AppError, type RequestContext } from "@repo/core";
import type { z } from "zod";
import type { AgentConfig } from "../config/agent-config.ts";

export type Channel = "public" | "internal" | "playground" | "eval";

/** What a tool's execute() receives besides its input. Never shown to the model. */
export type ToolContext = {
  ctx: RequestContext;
  runId: string;
  conversationId: string | null;
  channel: Channel;
  abortSignal: AbortSignal;
  /** Frozen knowledge the agent version may read. Set by the harness from the version, never by the model. */
  knowledge: { documentVersionIds: string[]; topK: number };
};

export type ToolDefinition<I = unknown, O = unknown> = {
  id: string;
  version: number;
  description: string;
  input: z.ZodType<I>;
  sideEffect: "none" | "write" | "external";
  /** Extra permission the caller needs beyond being allowed to chat (e.g. studio tools need agents:write). */
  requiredAction?: Action;
  timeoutMs?: number;
  // Method syntax keeps definitions storable as ToolDefinition<unknown>; the AI SDK validates against `input` first.
  execute(input: I, tc: ToolContext): Promise<O>;
};

export type SkillDefinition = {
  id: string;
  version: number;
  description: string;
  instructions: string;
  tools: { id: string; version: number }[];
};

export function defineTool<I, O>(def: ToolDefinition<I, O>): ToolDefinition<I, O> {
  return def;
}

export function defineSkill(def: SkillDefinition): SkillDefinition {
  return def;
}

/** OpenAI tool names allow only [a-zA-Z0-9_-]. */
export const toolName = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "_");

const key = (ref: { id: string; version: number }) => `${ref.id}@${ref.version}`;

export type ResolvedCapabilities = { tools: ToolDefinition[]; skills: SkillDefinition[] };

export type Catalog = ReturnType<typeof createCatalog>;

export function createCatalog(input: { tools: ToolDefinition[]; skills: SkillDefinition[] }) {
  const tools = new Map(input.tools.map((t) => [key(t), t]));
  const skills = new Map(input.skills.map((s) => [key(s), s]));

  return {
    tools: [...tools.values()],
    skills: [...skills.values()],

    /**
     * Checks that every referenced tool/skill exists (agents can only pick approved capabilities) and expands
     * skills into their tools. Throws VALIDATION_FAILED listing every unknown reference.
     */
    resolve(config: Pick<AgentConfig, "tools" | "skills">): ResolvedCapabilities {
      const unknown: string[] = [];
      const resolvedSkills = config.skills.flatMap((ref) => {
        const skill = skills.get(key(ref));
        if (!skill) unknown.push(`skill ${key(ref)}`);
        return skill ? [skill] : [];
      });

      const toolRefs = [...config.tools, ...resolvedSkills.flatMap((s) => s.tools)];
      const resolvedTools = new Map<string, ToolDefinition>();
      for (const ref of toolRefs) {
        const tool = tools.get(key(ref));
        if (tool) resolvedTools.set(tool.id, tool);
        else unknown.push(`tool ${key(ref)}`);
      }

      if (unknown.length > 0) {
        throw new AppError("VALIDATION_FAILED", "Agent references capabilities that are not in the catalog", {
          details: [...new Set(unknown)].map((message) => ({ path: "capabilities", message })),
        });
      }
      return { tools: [...resolvedTools.values()], skills: resolvedSkills };
    },
  };
}
