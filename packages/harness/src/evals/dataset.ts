import { AppError } from "@repo/core";
import { z } from "zod";

/** One assertion is a single-key map, as written in YAML: `- tool_called: sales.save_lead`. */
export const AssertionSpec = z
  .record(z.string(), z.unknown())
  .refine((a) => Object.keys(a).length === 1, "an assertion has exactly one key");
export type AssertionSpec = z.infer<typeof AssertionSpec>;

const UserTurn = z
  .object({
    user: z.string().min(1),
    /** Checked against this turn only; the case-level `assert` sees every turn. */
    assert: z.array(AssertionSpec).optional(),
  })
  .strict();
/** A UI action between turns (e.g. the visitor submits a form), provided by a capability. */
const ActionTurn = z.object({ action: z.string().min(1), input: z.unknown().optional() }).strict();
export const Turn = z.union([UserTurn, ActionTurn]);
export type Turn = z.infer<typeof Turn>;

export const Faults = z
  .object({
    /** Every model call fails like an unavailable provider. */
    provider: z.literal("error").optional(),
    /** Catalog tool id → how it fails. */
    tools: z.record(z.string(), z.enum(["error", "timeout"])).optional(),
  })
  .strict();
export type Faults = z.infer<typeof Faults>;

export const EvalCase = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase-kebab id"),
    category: z.string().min(1),
    description: z.string().optional(),
    faults: Faults.optional(),
    turns: z.array(Turn).min(1),
    assert: z.array(AssertionSpec).default([]),
  })
  .strict();
export type EvalCase = z.infer<typeof EvalCase>;

export const Dataset = z.array(EvalCase).superRefine((cases, ctx) => {
  const seen = new Set<string>();
  for (const [i, c] of cases.entries()) {
    if (seen.has(c.id))
      ctx.addIssue({ code: "custom", path: [i, "id"], message: `duplicate case id "${c.id}"` });
    seen.add(c.id);
  }
});

export function parseDataset(input: unknown): EvalCase[] {
  const result = Dataset.safeParse(input);
  if (result.success) return result.data;
  const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  throw new AppError("VALIDATION_FAILED", "Invalid evaluation dataset", { details: issues });
}
