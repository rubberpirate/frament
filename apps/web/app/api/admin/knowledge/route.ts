import { AppError, authorize, createFsBlobStore, knowledgeRepo } from "@repo/core";
import { requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

function kb(ctx: Awaited<ReturnType<typeof requireContext>>) {
  return knowledgeRepo(
    { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
    ctx,
  );
}

/** Uploads one document into a collection and queues ingestion. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "knowledge:manage");
  const form = await req.formData();
  const collectionId = String(form.get("collectionId") ?? "");
  const file = form.get("file");
  if (!collectionId || !(file instanceof File)) {
    throw new AppError("VALIDATION_FAILED", "collectionId and file are required");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { versionId, created } = await kb(ctx).registerUpload({
    collectionId,
    fileName: file.name,
    bytes,
  });
  const { status } = await kb(ctx).getVersion(versionId);
  if (status !== "ready") {
    await server.jobs.ingest.send({ orgId: ctx.principal.orgId, versionId }, { singletonKey: versionId });
  }
  return Response.json({ versionId, created, status }, { status: created ? 201 : 200 });
});
