import { authorize, type Db, maskPii, type RequestContext } from "@repo/core";
import { and, eq, sql } from "drizzle-orm";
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

    async setTraceId(runId: string, traceId: string): Promise<void> {
      await db.update(run).set({ traceId }).where(scoped(runId));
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

    async listForConversation(conversationId: string) {
      authorize(ctx, "conversations:read");
      return db
        .select()
        .from(run)
        .where(and(eq(run.orgId, orgId), eq(run.conversationId, conversationId)));
    },

    /** Latency and token totals for the admin overview. */
    async overview() {
      authorize(ctx, "metrics:read");
      const [row] = await db
        .select({
          runs: sql<number>`count(*)::int`,
          failed: sql<number>`count(*) filter (where ${run.status} <> 'succeeded')::int`,
          tokens: sql<number>`coalesce(sum(${run.inputTokens}), 0)::int + coalesce(sum(${run.outputTokens}), 0)::int`,
          p50: sql<number>`percentile_cont(0.5) within group (order by ${run.latencyMs})`,
          p95: sql<number>`percentile_cont(0.95) within group (order by ${run.latencyMs})`,
        })
        .from(run)
        .where(and(eq(run.orgId, orgId), sql`${run.latencyMs} is not null`));
      return {
        runs: row?.runs ?? 0,
        failed: row?.failed ?? 0,
        tokens: row?.tokens ?? 0,
        p50: row?.p50 ?? null,
        p95: row?.p95 ?? null,
      };
    },
  };
}
