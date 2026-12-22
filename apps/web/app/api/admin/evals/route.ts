import { AppError, authorize } from "@repo/core";
import { agentsRepo, releasesRepo } from "@repo/harness";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

const Body = z.object({
  agentId: z.string().min(1),
  versionId: z.string().min(1),
});

/** Starts an evaluation in the background. The full suite takes minutes, so the request only enqueues the job. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "evals:run");
  if (ctx.principal.kind !== "user")
    throw new AppError("FORBIDDEN", "Only signed-in users can run evaluations");
  const body = await parseBody(req, Body);
  await agentsRepo(server.db, ctx).getVersion(body.agentId, body.versionId);
  const releases = releasesRepo(server.db, ctx);
  const evalRunId = await releases.startEval(body.versionId);
  try {
    await server.jobs.eval.send(
      {
        orgId: ctx.principal.orgId,
        agentId: body.agentId,
        versionId: body.versionId,
        evalRunId,
        userId: ctx.principal.userId,
        role: ctx.principal.role,
      },
      { singletonKey: body.versionId },
    );
  } catch (error) {
    await releases.finishEval(evalRunId, null).catch(() => undefined);
    throw error;
  }
  return Response.json({ evalRunId, status: "evaluating" }, { status: 202 });
});

/** Polls the latest eval run for a version. */
export const GET = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "evals:read");
  const versionId = new URL(req.url).searchParams.get("versionId") ?? "";
  if (!versionId) throw new AppError("VALIDATION_FAILED", "versionId is required");
  const run = await releasesRepo(server.db, ctx).latestEval(versionId);
  return Response.json({ run });
});
