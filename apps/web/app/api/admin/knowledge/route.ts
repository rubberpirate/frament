import { AppError, authorize, createFsBlobStore, knowledgeRepo, mimeTypeFor } from "@repo/core";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";
import { uploadFilesFromForm } from "./files";

const NewCollection = z.object({
  slug: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(80),
});

function kb(ctx: Awaited<ReturnType<typeof requireContext>>) {
  return knowledgeRepo(
    { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
    ctx,
  );
}

/** Creates a collection, or uploads one or more documents into a collection and queues ingestion. */
export const POST = route(async (req) => {
  const ctx = await requireContext(req);
  authorize(ctx, "knowledge:manage");
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await parseBody(req, NewCollection);
    const id = await kb(ctx).createCollection(body.slug, body.name);
    return Response.json({ id, slug: body.slug, name: body.name }, { status: 201 });
  }
  const form = await req.formData();
  const collectionId = String(form.get("collectionId") ?? "");
  if (!collectionId)
    throw new AppError("VALIDATION_FAILED", "collectionId and at least one file are required");
  const files = uploadFilesFromForm(form);
  // Reject the whole batch before writing, so one bad file does not leave a partial upload.
  for (const file of files) mimeTypeFor(file.name);

  const uploaded = [];
  for (const file of files) {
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
    uploaded.push({ fileName: file.name, versionId, created, status });
  }
  const created = uploaded.some((row) => row.created);
  return Response.json(
    {
      uploaded,
      count: uploaded.length,
      status: uploaded.every((row) => row.status === "ready") ? "ready" : "queued",
    },
    { status: created ? 201 : 200 },
  );
});
