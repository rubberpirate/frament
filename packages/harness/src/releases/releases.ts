import { AppError, authorize, type BlobStore, type Db, type RequestContext } from "@repo/core";
import { and, desc, eq, inArray } from "drizzle-orm";
import { agentsRepo } from "../agents/agents.repo.ts";
import { agentVersion, deployment, type VersionStatus } from "../agents/agents.schema.ts";
import type { FrozenVersion } from "../agents/freeze.ts";
import { parseAgentConfig } from "../config/agent-config.ts";
import { evalRun, type ReleaseAction, releaseEvent } from "./releases.schema.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type EvalOutcome = { total: number; passed: number; mandatoryFailed: number; report: unknown };

/** A run passes only with zero mandatory failures and a pass rate at or above the version's threshold. */
export function evalPassed(
  outcome: { total: number; passed: number; mandatoryFailed: number },
  threshold: number,
) {
  const passRate = outcome.total > 0 ? outcome.passed / outcome.total : 0;
  return { passRate, ok: outcome.mandatoryFailed === 0 && passRate >= threshold };
}

/**
 * The release lifecycle: candidate → evaluating → eval_passed | eval_failed → approved → published → rolled_back.
 * Every transition is checked here on the server and audited; this is the only code that moves the
 * deployment pointer, so nothing reaches live traffic without a passing evaluation and an approval.
 */
export function releasesRepo(db: Db, ctx: RequestContext, deps: { blobs?: BlobStore } = {}) {
  const orgId = ctx.principal.orgId;
  const p = ctx.principal;
  const actor =
    p.kind === "user" ? `user:${p.userId}` : p.kind === "service" ? `service:${p.apiKeyId}` : "visitor";

  async function lockVersion(tx: Tx, versionId: string) {
    const [row] = await tx
      .select()
      .from(agentVersion)
      .where(and(eq(agentVersion.id, versionId), eq(agentVersion.orgId, orgId)))
      .for("update");
    if (!row) throw new AppError("NOT_FOUND", "Agent version not found");
    return row;
  }

  async function move(tx: Tx, versionId: string, from: readonly VersionStatus[], to: VersionStatus) {
    const row = await lockVersion(tx, versionId);
    if (!from.includes(row.status)) {
      throw new AppError(
        "CONFLICT",
        `Version v${row.number} is ${row.status}; expected ${from.join(" or ")}`,
      );
    }
    await tx.update(agentVersion).set({ status: to }).where(eq(agentVersion.id, versionId));
    return row;
  }

  function audit(tx: Tx, row: { agentId: string; id: string }, action: ReleaseAction, detail?: unknown) {
    return tx
      .insert(releaseEvent)
      .values({ orgId, agentId: row.agentId, versionId: row.id, action, actor, detail });
  }

  return {
    async createCandidate(agentId: string, frozen: FrozenVersion) {
      const agents = agentsRepo(db, ctx);
      const version = await agents.createVersion(agentId, frozen);
      // Freeze the draft's eval cases with the version; null falls back to the YAML dataset at eval time.
      await agents.freezeEvalCases(agentId, version.id, null);
      await db.insert(releaseEvent).values({
        orgId,
        agentId,
        versionId: version.id,
        action: "candidate_created",
        actor,
        detail: { configHash: frozen.configHash },
      });
      return version;
    },

    /** Starts an evaluation; a version can be re-evaluated until it is approved. Returns the eval run id. */
    async startEval(versionId: string): Promise<string> {
      authorize(ctx, "evals:run");
      return db.transaction(async (tx) => {
        const row = await move(tx, versionId, ["candidate", "eval_failed", "eval_passed"], "evaluating");
        const [run] = await tx.insert(evalRun).values({ orgId, agentVersionId: versionId }).returning();
        if (!run) throw new Error("eval run insert returned no row");
        await audit(tx, row, "eval_started", { evalRunId: run.id });
        return run.id;
      });
    },

    /** Records the result and moves the version to eval_passed or eval_failed. `outcome: null` = runner crashed. */
    async finishEval(evalRunId: string, outcome: EvalOutcome | null) {
      authorize(ctx, "evals:run");
      return db.transaction(async (tx) => {
        const [run] = await tx
          .select()
          .from(evalRun)
          .where(and(eq(evalRun.id, evalRunId), eq(evalRun.orgId, orgId)))
          .for("update");
        if (!run) throw new AppError("NOT_FOUND", "Eval run not found");
        if (run.status !== "running") throw new AppError("CONFLICT", "Eval run already finished");
        const version = await lockVersion(tx, run.agentVersionId);
        const threshold = parseAgentConfig(version.config).evaluation.passThreshold;
        const verdict = outcome ? evalPassed(outcome, threshold) : { passRate: 0, ok: false };
        await tx
          .update(evalRun)
          .set({
            status: outcome ? "completed" : "errored",
            ...(outcome && { ...outcome, passRate: verdict.passRate }),
            finishedAt: new Date(),
          })
          .where(eq(evalRun.id, evalRunId));
        await move(tx, version.id, ["evaluating"], verdict.ok ? "eval_passed" : "eval_failed");
        await audit(tx, version, verdict.ok ? "eval_passed" : "eval_failed", {
          evalRunId,
          passRate: verdict.passRate,
          mandatoryFailed: outcome?.mandatoryFailed ?? null,
          threshold,
        });
        return verdict;
      });
    },

    async approve(versionId: string) {
      authorize(ctx, "releases:manage");
      await db.transaction(async (tx) => {
        const row = await move(tx, versionId, ["eval_passed"], "approved");
        await audit(tx, row, "approved");
      });
    },

    /**
     * Makes an approved version live. Re-checks the latest eval run here rather than trusting the status alone,
     * so a hand-edited status can't skip the gate.
     */
    async publish(versionId: string) {
      authorize(ctx, "releases:manage");
      await db.transaction(async (tx) => {
        const row = await move(tx, versionId, ["approved"], "published");
        const [latest] = await tx
          .select()
          .from(evalRun)
          .where(and(eq(evalRun.agentVersionId, versionId), eq(evalRun.status, "completed")))
          .orderBy(desc(evalRun.startedAt))
          .limit(1);
        const threshold = parseAgentConfig(row.config).evaluation.passThreshold;
        if (!latest || !evalPassed(nonNull(latest), threshold).ok) {
          throw new AppError("CONFLICT", `Version v${row.number} has no passing evaluation`);
        }
        const previous = await swapPointer(tx, row.agentId, versionId);
        const artifactKey = deps.blobs ? artifactKeyFor(row) : null;
        await audit(tx, row, "published", { evalRunId: latest.id, previousVersionId: previous, artifactKey });
        // Written inside the transaction: if storing the artifact fails, the publish rolls back.
        if (deps.blobs && artifactKey) {
          const artifact = {
            agentId: row.agentId,
            version: row.number,
            configHash: row.configHash,
            harnessVersion: row.harnessVersion,
            config: row.config,
            resolved: row.resolved,
            evaluation: {
              evalRunId: latest.id,
              passRate: latest.passRate,
              mandatoryFailed: latest.mandatoryFailed,
              report: latest.report,
            },
            publishedAt: new Date().toISOString(),
            publishedBy: actor,
          };
          await deps.blobs.put(artifactKey, new TextEncoder().encode(JSON.stringify(artifact, null, 2)));
        }
      });
    },

    /** Recent eval runs across the org, newest first. */
    async listEvals(limit = 50) {
      authorize(ctx, "evals:read");
      return db
        .select({
          id: evalRun.id,
          agentVersionId: evalRun.agentVersionId,
          status: evalRun.status,
          total: evalRun.total,
          passed: evalRun.passed,
          passRate: evalRun.passRate,
          mandatoryFailed: evalRun.mandatoryFailed,
          report: evalRun.report,
          startedAt: evalRun.startedAt,
          finishedAt: evalRun.finishedAt,
          agentId: agentVersion.agentId,
          version: agentVersion.number,
        })
        .from(evalRun)
        .innerJoin(agentVersion, eq(agentVersion.id, evalRun.agentVersionId))
        .where(eq(evalRun.orgId, orgId))
        .orderBy(desc(evalRun.startedAt))
        .limit(limit);
    },

    /** Latest eval run for a version, for the admin UI to poll while a job is running. */
    async latestEval(versionId: string) {
      authorize(ctx, "evals:read");
      const [version] = await db
        .select({ id: agentVersion.id })
        .from(agentVersion)
        .where(and(eq(agentVersion.id, versionId), eq(agentVersion.orgId, orgId)));
      if (!version) throw new AppError("NOT_FOUND", "Agent version not found");
      const [run] = await db
        .select()
        .from(evalRun)
        .where(and(eq(evalRun.agentVersionId, versionId), eq(evalRun.orgId, orgId)))
        .orderBy(desc(evalRun.startedAt))
        .limit(1);
      return run ?? null;
    },

    /** The JSON artifact stored when a version was published, or null. */
    async artifact(versionId: string): Promise<Uint8Array | null> {
      authorize(ctx, "evals:read");
      const [row] = await db
        .select()
        .from(agentVersion)
        .where(and(eq(agentVersion.id, versionId), eq(agentVersion.orgId, orgId)));
      if (!row) throw new AppError("NOT_FOUND", "Agent version not found");
      return deps.blobs ? deps.blobs.get(artifactKeyFor(row)) : null;
    },

    /** Points live traffic back to the previous version (or a chosen, earlier published one). */
    async rollback(agentId: string, targetVersionId?: string) {
      authorize(ctx, "releases:manage");
      await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(deployment)
          .where(and(eq(deployment.agentId, agentId), eq(deployment.orgId, orgId)))
          .for("update");
        if (!current) throw new AppError("NOT_FOUND", "Agent has no published version");
        const targetId = targetVersionId ?? current.previousVersionId;
        if (!targetId) throw new AppError("CONFLICT", "There is no previous version to roll back to");
        if (targetId === current.activeVersionId)
          throw new AppError("CONFLICT", "That version is already live");
        const [target] = await tx
          .select()
          .from(agentVersion)
          .where(
            and(
              eq(agentVersion.id, targetId),
              eq(agentVersion.agentId, agentId),
              inArray(agentVersion.status, ["published", "rolled_back"]),
            ),
          );
        if (!target) throw new AppError("CONFLICT", "Only a previously published version can be restored");
        const from = await move(tx, current.activeVersionId, ["published"], "rolled_back");
        await tx.update(agentVersion).set({ status: "published" }).where(eq(agentVersion.id, targetId));
        await swapPointer(tx, agentId, targetId);
        await audit(tx, from, "rolled_back", { toVersionId: targetId });
      });
    },
  };

  async function swapPointer(tx: Tx, agentId: string, versionId: string): Promise<string | null> {
    const [current] = await tx
      .select({ active: deployment.activeVersionId })
      .from(deployment)
      .where(eq(deployment.agentId, agentId))
      .for("update");
    await tx
      .insert(deployment)
      .values({ agentId, orgId, activeVersionId: versionId })
      .onConflictDoUpdate({
        target: deployment.agentId,
        set: {
          activeVersionId: versionId,
          previousVersionId: current?.active ?? null,
          updatedAt: new Date(),
        },
      });
    return current?.active ?? null;
  }
}

const artifactKeyFor = (v: { orgId: string; agentId: string; number: number }) =>
  `releases/${v.orgId}/${v.agentId}/v${v.number}.json`;

function nonNull(run: { total: number | null; passed: number | null; mandatoryFailed: number | null }) {
  return {
    total: run.total ?? 0,
    passed: run.passed ?? 0,
    mandatoryFailed: run.mandatoryFailed ?? Number.POSITIVE_INFINITY,
  };
}
