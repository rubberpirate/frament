import { AppError, authorize, createFsBlobStore, knowledgeRepo } from "@repo/core";
import { agentsRepo, parseAgentConfig, parseDataset } from "@repo/harness";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

const SaveDraft = z.object({
  agentId: z.string().min(1),
  config: z.unknown(),
});
const SaveCases = z.object({
  agentId: z.string().min(1),
  cases: z.unknown(),
});

async function customerConfig(ctx: Awaited<ReturnType<typeof requireContext>>, input: unknown) {
  const config = parseAgentConfig(input);
  const studio = [...config.tools, ...config.skills].filter((r) => r.id.startsWith("studio."));
  if (studio.length > 0) {
    throw new AppError("VALIDATION_FAILED", "Studio capabilities are reserved for the Studio builder");
  }
  server.catalog.resolve(config);
  const kb = knowledgeRepo(
    { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
    ctx,
  );
  const known = new Set((await kb.listCollections()).map((c) => c.slug));
  const unknown = config.knowledge.collectionIds.filter((s) => !known.has(s));
  if (unknown.length > 0) {
    throw new AppError("VALIDATION_FAILED", `Unknown knowledge collection: ${unknown.join(", ")}`);
  }
  return config;
}

/** The current draft of one agent, for the Studio's config panel. */
export const GET = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const agentId = new URL(req.url).searchParams.get("agentId") ?? "";
  const agents = agentsRepo(server.db, ctx);
  const draft = await agents.getDraft(agentId);
  const live = await agents.getActive(agentId).catch(() => null);
  return Response.json({
    ...draft,
    evalCases: (await agents.evalCases(agentId)) ?? [],
    live: live ? { number: live.version.number, config: live.version.config } : null,
    versions: await agents.versions(agentId),
    collections: await knowledgeRepo(
      { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
      ctx,
    ).listCollections(),
  });
});

/** Saves an edited draft from the JSON config editor. */
export const PUT = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const body = await parseBody(req, SaveDraft);
  const agents = agentsRepo(server.db, ctx);
  const draft = await agents.getDraft(body.agentId);
  const config = await customerConfig(ctx, body.config);
  await agents.saveDraft(draft.slug, config);
  return Response.json(await agents.getDraft(body.agentId));
});

/** Replaces the draft's eval cases from the Studio editor. */
export const PATCH = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "agents:write");
  const body = await parseBody(req, SaveCases);
  const cases = parseDataset(body.cases);
  await agentsRepo(server.db, ctx).saveEvalCases(body.agentId, cases);
  return Response.json({ cases });
});
