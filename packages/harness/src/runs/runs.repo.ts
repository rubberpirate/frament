import { type Db, maskPii, type RequestContext } from "@repo/core";
import { and, eq } from "drizzle-orm";
import { type RunStatus, run, toolCall } from "./runs.schema.ts";

export type RunStart = {
  agentVersionId: string | null;
  conversationId: string | null;
  channel: string;
  modelId: string;
};

export type RunEnd = {
  status: Exclude<RunStatus, "running">;
  stepCount: number;
  inputTokens?: number;
  outputTokens?: number;
  stoppedBy?: string;
  errorCode?: string;
};

export type ToolCallRecord = {
  toolCallId: string;
  toolName: string;
  input: unknown;
  output: unknown;
  status: "ok" | "error";
  errorCode?: string;
  durationMs: number;
};

/** Org-scoped access to runs; a run from another org is invisible. */
export function runsRepo(db: Db, ctx: RequestContext) {
  const orgId = ctx.principal.orgId;
  const scoped = (runId: string) => and(eq(run.id, runId), eq(run.orgId, orgId));

  return {
    async start(input: RunStart): Promise<string> {
      const [row] = await db
        .insert(run)
        .values({ orgId, ...input })
        .returning({ id: run.id });
      if (!row) throw new Error("run insert returned no row");
      return row.id;
    },

    async heartbeat(runId: string, stepCount: number): Promise<void> {
      await db.update(run).set({ heartbeatAt: new Date(), stepCount }).where(scoped(runId));
    },

    async finish(runId: string, startedAt: number, end: RunEnd): Promise<void> {
      await db
        .update(run)
        .set({ ...end, latencyMs: Date.now() - startedAt, endedAt: new Date() })
        .where(scoped(runId));
    },

    async recordToolCall(runId: string, record: ToolCallRecord): Promise<void> {
      await db.insert(toolCall).values({
        ...record,
        runId,
        orgId,
        input: maskPii(record.input),
        output: maskPii(record.output),
      });
    },

    async get(runId: string) {
      const [row] = await db.select().from(run).where(scoped(runId));
      if (!row) return null;
      const calls = await db.select().from(toolCall).where(eq(toolCall.runId, runId));
      return { ...row, toolCalls: calls };
    },
  };
}
