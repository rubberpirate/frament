import { createCapabilityCatalog } from "@repo/capabilities";
import {
  AppError,
  authorize,
  createFsBlobStore,
  knowledgeRepo,
  recordPromptVersion,
  retrieve,
} from "@repo/core";
import { agentsRepo, freezeAgentConfig, releasesRepo } from "@repo/harness";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

const Body = z.object({
  action: z.enum(["candidate", "approve", "publish", "rollback"]),
  agentId: z.string().min(1),
  versionId: z.string().min(1).optional(),
});

function releases(ctx: Awaited<ReturnType<typeof requireContext>>) {
  return releasesRepo(server.db, ctx, { blobs: createFsBlobStore(server.env.BLOB_DIR) });
}

/** Version timeline for one agent. */
export const GET = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "evals:read");
  const agentId = new URL(req.url).searchParams.get("agentId") ?? "";
  if (!agentId) throw new AppError("VALIDATION_FAILED", "agentId is required");
  const versions = await agentsRepo(server.db, ctx).versions(agentId);
  const repo = releasesRepo(server.db, ctx);
  return Response.json({
    versions: await Promise.all(versions.map(async (v) => ({ ...v, eval: await repo.latestEval(v.id) }))),
  });
});

/** Release lifecycle actions. Analysts may create a candidate; only admins approve, publish or roll back. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  const body = await parseBody(req, Body);
  const agents = agentsRepo(server.db, ctx);
  const repo = releases(ctx);

  if (body.action === "candidate") {
    authorize(ctx, "agents:write");
    const draft = await agents.getDraft(body.agentId);
    const studio = [...draft.config.tools, ...draft.config.skills].filter((r) => r.id.startsWith("studio."));
    if (studio.length > 0) {
      throw new AppError("VALIDATION_FAILED", "Studio capabilities are reserved for the Studio builder");
    }
    const embedder = server.models.embedder();
    const kb = knowledgeRepo({ db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder }, ctx);
    const frozen = await freezeAgentConfig(draft.config, {
      catalog: createCapabilityCatalog({
        db: server.db,
        search: (c, input) => retrieve(server.db, c, embedder, input),
      }),
      resolveModelId: server.models.resolveChatId,
      readyVersionIds: async (slugs) => kb.readyVersionIds(await kb.collectionIdsBySlug(slugs)),
    });
    const version = await repo.createCandidate(body.agentId, frozen);
    return Response.json(version, { status: 201 });
  }

  if (body.action === "rollback") {
    authorize(ctx, "releases:manage");
    await repo.rollback(body.agentId, body.versionId);
    return Response.json({ ok: true });
  }

  if (!body.versionId) throw new AppError("VALIDATION_FAILED", "versionId is required");
  authorize(ctx, "releases:manage");
  if (body.action === "approve") await repo.approve(body.versionId);
  else {
    await repo.publish(body.versionId);
    const published = await agents.getVersion(body.agentId, body.versionId);
    await recordPromptVersion({
      name: published.agent.slug,
      prompt: published.version.config.instructions,
      labels: [`v${published.version.number}`, published.version.configHash.slice(0, 12)],
    });
  }
  return Response.json({ ok: true });
});
