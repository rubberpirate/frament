import { can, isAppError } from "@repo/core";
import { type ToolSet, tool } from "ai";
import type { ToolContext, ToolDefinition } from "../catalog/catalog.ts";
import { toolName } from "../catalog/catalog.ts";

export type ToolOutcome<O = unknown> =
  { ok: true; data: O } | { ok: false; error: { code: string; message: string } };

const DEFAULT_TIMEOUT_MS = 10_000;

const fail = (code: string, message: string): ToolOutcome<never> => ({ ok: false, error: { code, message } });

/** True when the principal may use the tool at all. Applied before the model sees tools and again per call. */
export const toolAllowed = (def: ToolDefinition, tc: ToolContext) =>
  !def.requiredAction || can(tc.ctx, def.requiredAction);

/**
 * Builds the AI SDK tool set for one turn. The model only sees tools that are both in the agent's config and
 * permitted for the caller. Each call is re-checked, budgeted and time-limited, and failures come back as a
 * typed `{ ok: false }` result the model can react to instead of an exception that kills the turn.
 */
export function buildToolSet(
  defs: ToolDefinition[],
  tc: ToolContext,
  limits: { maxToolCallsPerTurn: number },
): ToolSet {
  let calls = 0;
  const tools: ToolSet = {};

  for (const def of defs.filter((d) => toolAllowed(d, tc))) {
    tools[toolName(def.id)] = tool({
      description: def.description,
      inputSchema: def.input,
      execute: async (input): Promise<ToolOutcome> => {
        calls += 1;
        if (calls > limits.maxToolCallsPerTurn) {
          return fail(
            "TOOL_BUDGET_EXCEEDED",
            "Tool call limit for this turn reached; answer with what you have.",
          );
        }
        if (!toolAllowed(def, tc)) return fail("FORBIDDEN", "This tool is not available.");
        return runWithTimeout(def, input, tc);
      },
    });
  }
  return tools;
}

async function runWithTimeout(def: ToolDefinition, input: unknown, tc: ToolContext): Promise<ToolOutcome> {
  const timeout = AbortSignal.timeout(def.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const signal = AbortSignal.any([tc.abortSignal, timeout]);
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });

  try {
    const data = await Promise.race([def.execute(input, { ...tc, abortSignal: signal }), aborted]);
    return { ok: true, data };
  } catch (error) {
    if (timeout.aborted) return fail("TOOL_TIMEOUT", "The tool took too long to respond.");
    if (tc.abortSignal.aborted) return fail("ABORTED", "The turn was cancelled.");
    // Only AppError messages are written for users; anything else may contain internals.
    if (isAppError(error)) return fail(error.code, error.message);
    return fail("TOOL_FAILED", "The tool failed unexpectedly.");
  }
}
