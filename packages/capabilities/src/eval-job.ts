import path from "node:path";
import {
  type Db,
  flushTelemetry,
  type JobQueue,
  logger,
  type RequestContext,
  recordEvalScore,
} from "@repo/core";
import {
  agentsRepo,
  type EvalCase,
  type EvalDeps,
  parseDataset,
  releasesRepo,
  runEvalSuite,
} from "@repo/harness";
import { z } from "zod";

export const EvalPayload = z.object({
  orgId: z.string().min(1),
  agentId: z.string().min(1),
  versionId: z.string().min(1),
  evalRunId: z.string().min(1),
  /** Who pressed "Run evaluation"; the worker acts with that person's role so the audit trail names them. */
  userId: z.string().min(1),
  role: z.enum(["owner", "admin", "analyst"]),
});
export type EvalPayload = z.infer<typeof EvalPayload>;

/** One evaluation takes minutes (26 cases against a rate-limited model), so it runs as a background job. */
export function defineEvalJob(queue: JobQueue) {
  return queue.define("eval.run", EvalPayload, { retryLimit: 0, expireInSeconds: 3600 });
}

/**
 * The cases a version is judged on: the ones frozen with it, else the YAML dataset named in its config.
 * `agentsDir` is the repo's agents/ folder.
 */
export async function casesForVersion(
  db: Db,
  ctx: RequestContext,
  versionId: string,
  datasetId: string | null,
  agentsDir: string,
): Promise<EvalCase[]> {
  const frozen = await agentsRepo(db, ctx).versionEvalCases(versionId);
  if (frozen) return parseDataset(frozen);
  if (!datasetId) return [];
  const file = Bun.file(path.join(agentsDir, datasetId, "evals.yaml"));
  if (!(await file.exists())) return [];
  return parseDataset(Bun.YAML.parse(await file.text()));
}

export function handleEval(
  deps: Omit<EvalDeps, "ctx"> & { agentsDir: string },
): (payload: EvalPayload) => Promise<void> {
  return async (p) => {
    const ctx: RequestContext = {
      principal: { kind: "user", userId: p.userId, orgId: p.orgId, role: p.role },
      requestId: `job:eval.run:${p.evalRunId}`,
    };
    const releases = releasesRepo(deps.db, ctx);
    try {
      const { version } = await agentsRepo(deps.db, ctx).getVersion(p.agentId, p.versionId);
      const cases = await casesForVersion(
        deps.db,
        ctx,
        p.versionId,
        version.config.evaluation.datasetId,
        deps.agentsDir,
      );
      if (cases.length === 0) throw new Error("no eval cases for this version");
      const outcome = await runEvalSuite(
        { ...deps, ctx },
        { agentId: p.agentId, versionId: p.versionId, cases, failFast: true },
      );
      await releases.finishEval(p.evalRunId, outcome);
      recordEvalScore({
        name: "eval_pass_rate",
        value: outcome.total > 0 ? outcome.passed / outcome.total : 0,
        comment: p.versionId,
      });
      await flushTelemetry();
    } catch (error) {
      logger.error(
        { evalRunId: p.evalRunId, err: error instanceof Error ? error.message : "unknown" },
        "eval failed",
      );
      await releases.finishEval(p.evalRunId, null).catch(() => undefined);
    }
  };
}
