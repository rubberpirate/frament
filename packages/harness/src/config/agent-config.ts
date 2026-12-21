import { AppError } from "@repo/core";
import { z } from "zod";

const CapabilityRef = z.object({ id: z.string().min(1), version: z.number().int().positive() });

/**
 * The contract for an agent. Everything an agent does is described here; adding an agent means writing one
 * of these (YAML or JSON), never new code. Catalog membership of tools/skills is checked separately.
 */
export const AgentConfig = z.object({
  schemaVersion: z.literal(1),
  name: z.string().min(1).max(80),
  description: z.string().max(500).default(""),
  audience: z.enum(["public", "internal"]),
  model: z
    .object({
      id: z.string().min(1).default("chat-default"),
      temperature: z.number().min(0).max(1).default(0.3),
      maxOutputTokens: z.number().int().min(100).max(4000).default(1200),
    })
    .prefault({}),
  instructions: z.string().min(1).max(8000),
  knowledge: z
    .object({
      collectionIds: z.array(z.string()).default([]),
      topK: z.number().int().min(1).max(12).default(6),
      requireCitations: z.boolean().default(true),
    })
    .prefault({}),
  tools: z.array(CapabilityRef).default([]),
  skills: z.array(CapabilityRef).default([]),
  policies: z
    .object({
      maxSteps: z.number().int().min(1).max(10).default(5),
      maxToolCallsPerTurn: z.number().int().min(0).max(10).default(6),
      turnTimeoutMs: z.number().int().min(1000).max(120_000).default(90_000),
      maxInputChars: z.number().int().min(100).max(8000).default(4000),
      historyWindow: z.number().int().min(2).max(40).default(20),
    })
    .prefault({}),
  evaluation: z
    .object({
      datasetId: z.string().nullable().default(null),
      passThreshold: z.number().min(0).max(1).default(0.85),
      mandatoryCategories: z.array(z.string()).default([]),
    })
    .prefault({}),
});

export type AgentConfig = z.infer<typeof AgentConfig>;
export type AgentConfigInput = z.input<typeof AgentConfig>;

export function parseAgentConfig(input: unknown): AgentConfig {
  const result = AgentConfig.safeParse(input);
  if (result.success) return result.data;
  const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  throw new AppError("VALIDATION_FAILED", "Invalid agent configuration", { details: issues });
}
