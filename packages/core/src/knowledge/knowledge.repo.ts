import { createHash } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../data/db.ts";
import { AppError } from "../errors.ts";
import { authorize, type RequestContext } from "../identity/authorize.ts";
import type { Embedder } from "../inference/embeddings.ts";
import type { BlobStore } from "../storage/blob-store.ts";
import { chunkMarkdown } from "./chunk.ts";
import { chunk, document, documentVersion, knowledgeCollection } from "./knowledge.schema.ts";
import { mimeTypeFor, parseDocument, type SupportedType } from "./parse.ts";

export type KnowledgeDeps = { db: Db; blobs: BlobStore; embedder: Embedder };

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Org-scoped knowledge management. Ingestion is split in two so the slow half can run in a background job. */
export function knowledgeRepo({ db, blobs, embedder }: KnowledgeDeps, ctx: RequestContext) {
  const orgId = ctx.principal.orgId;

  async function getVersion(versionId: string) {
    const [row] = await db
      .select()
      .from(documentVersion)
      .where(and(eq(documentVersion.id, versionId), eq(documentVersion.orgId, orgId)));
    if (!row) throw new AppError("NOT_FOUND", "Document version not found");
    return row;
  }

  return {
    async createCollection(slug: string, name: string): Promise<string> {
      authorize(ctx, "knowledge:manage");
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new AppError("VALIDATION_FAILED", "Collection slug must be lowercase kebab-case");
      }
      return this.ensureCollection(slug, name);
    },

    async ensureCollection(slug: string, name: string): Promise<string> {
      await db.insert(knowledgeCollection).values({ orgId, slug, name }).onConflictDoNothing();
      const [row] = await db
        .select({ id: knowledgeCollection.id })
        .from(knowledgeCollection)
        .where(and(eq(knowledgeCollection.orgId, orgId), eq(knowledgeCollection.slug, slug)));
      if (!row) throw new Error("collection upsert returned no row");
      return row.id;
    },

    /**
     * Stores the file and records a pending version. Identical content for the same document returns the
     * existing version (`created: false`), which makes re-uploads and retried requests idempotent.
     */
    async registerUpload(input: { collectionId: string; fileName: string; bytes: Uint8Array }) {
      const [collection] = await db
        .select({ id: knowledgeCollection.id })
        .from(knowledgeCollection)
        .where(and(eq(knowledgeCollection.id, input.collectionId), eq(knowledgeCollection.orgId, orgId)));
      if (!collection) throw new AppError("NOT_FOUND", "Collection not found");

      const mimeType = mimeTypeFor(input.fileName);
      const contentHash = sha256(input.bytes);
      await db
        .insert(document)
        .values({ orgId, collectionId: collection.id, sourcePath: input.fileName, title: input.fileName })
        .onConflictDoNothing();
      const [doc] = await db
        .select({ id: document.id })
        .from(document)
        .where(and(eq(document.collectionId, collection.id), eq(document.sourcePath, input.fileName)));
      if (!doc) throw new Error("document upsert returned no row");

      const blobKey = `${orgId}/documents/${doc.id}/${contentHash}`;
      await blobs.put(blobKey, input.bytes);
      const [created] = await db
        .insert(documentVersion)
        .values({ orgId, documentId: doc.id, contentHash, blobKey, mimeType })
        .onConflictDoNothing()
        .returning({ id: documentVersion.id });
      if (created) return { versionId: created.id, created: true };

      const [existing] = await db
        .select({ id: documentVersion.id })
        .from(documentVersion)
        .where(and(eq(documentVersion.documentId, doc.id), eq(documentVersion.contentHash, contentHash)));
      if (!existing) throw new Error("document version lookup failed");
      return { versionId: existing.id, created: false };
    },

    /** Parse → chunk → embed → write chunks atomically. Safe to retry: a ready version is left untouched. */
    async ingest(versionId: string): Promise<{ status: "ready" | "failed"; chunkCount: number }> {
      const version = await getVersion(versionId);
      if (version.status === "ready") return { status: "ready", chunkCount: version.chunkCount };
      await db
        .update(documentVersion)
        .set({ status: "processing", error: null })
        .where(eq(documentVersion.id, versionId));

      try {
        const bytes = await blobs.get(version.blobKey);
        if (!bytes) throw new AppError("NOT_FOUND", "Stored file is missing");
        const [doc] = await db.select().from(document).where(eq(document.id, version.documentId));
        const parsed = await parseDocument(
          bytes,
          version.mimeType as SupportedType,
          doc?.sourcePath ?? "document",
        );
        const pieces = chunkMarkdown(parsed.markdown);
        // Embedding text includes the title and heading path so short chunks keep their context.
        const vectors = await embedder.embedDocuments(
          pieces.map((p) => `${parsed.title}\n${p.headingPath}\n\n${p.content}`),
        );

        await db.transaction(async (tx) => {
          await tx.delete(chunk).where(eq(chunk.documentVersionId, versionId));
          if (pieces.length > 0) {
            await tx.insert(chunk).values(
              pieces.map((p, i) => ({
                orgId,
                documentVersionId: versionId,
                ordinal: p.ordinal,
                headingPath: p.headingPath,
                content: p.content,
                embedding: vectors[i] ?? [],
              })),
            );
          }
          await tx.update(document).set({ title: parsed.title }).where(eq(document.id, version.documentId));
          await tx
            .update(documentVersion)
            .set({ status: "ready", chunkCount: pieces.length, embeddingModel: embedder.modelId })
            .where(eq(documentVersion.id, versionId));
        });
        return { status: "ready", chunkCount: pieces.length };
      } catch (error) {
        const message = error instanceof AppError ? error.message : "Ingestion failed";
        await db
          .update(documentVersion)
          .set({ status: "failed", error: message })
          .where(eq(documentVersion.id, versionId));
        throw error;
      }
    },

    getVersion,

    /** Latest ready version of every document in the given collections: what a new agent version freezes. */
    async readyVersionIds(collectionIds: string[]): Promise<string[]> {
      if (collectionIds.length === 0) return [];
      const rows = await db
        .selectDistinctOn([documentVersion.documentId], { id: documentVersion.id })
        .from(documentVersion)
        .innerJoin(document, eq(document.id, documentVersion.documentId))
        .where(
          and(
            eq(documentVersion.orgId, orgId),
            eq(documentVersion.status, "ready"),
            inArray(document.collectionId, collectionIds),
          ),
        )
        .orderBy(documentVersion.documentId, desc(documentVersion.createdAt));
      return rows.map((r) => r.id);
    },

    /** The org's collections, for pickers such as the Studio catalog. */
    async listCollections() {
      return db
        .select({
          id: knowledgeCollection.id,
          slug: knowledgeCollection.slug,
          name: knowledgeCollection.name,
        })
        .from(knowledgeCollection)
        .where(eq(knowledgeCollection.orgId, orgId))
        .orderBy(knowledgeCollection.slug);
    },

    /** Documents with their latest version status, for the admin knowledge page. */
    async listDocuments() {
      authorize(ctx, "metrics:read");
      return db
        .select({
          collection: knowledgeCollection.slug,
          title: document.title,
          sourcePath: document.sourcePath,
          status: documentVersion.status,
          error: documentVersion.error,
          chunkCount: documentVersion.chunkCount,
          createdAt: documentVersion.createdAt,
        })
        .from(document)
        .innerJoin(knowledgeCollection, eq(knowledgeCollection.id, document.collectionId))
        .innerJoin(documentVersion, eq(documentVersion.documentId, document.id))
        .where(eq(document.orgId, orgId))
        .orderBy(knowledgeCollection.slug, document.title, desc(documentVersion.createdAt));
    },

    /** Collection slugs (as written in agent configs) → ids, rejecting unknown slugs instead of freezing no knowledge. */
    async collectionIdsBySlug(slugs: string[]): Promise<string[]> {
      if (slugs.length === 0) return [];
      const rows = await db
        .select({ id: knowledgeCollection.id, slug: knowledgeCollection.slug })
        .from(knowledgeCollection)
        .where(and(eq(knowledgeCollection.orgId, orgId), inArray(knowledgeCollection.slug, slugs)));
      const missing = slugs.filter((s) => !rows.some((r) => r.slug === s));
      if (missing.length > 0) {
        throw new AppError("VALIDATION_FAILED", `Unknown knowledge collection: ${missing.join(", ")}`);
      }
      return rows.map((r) => r.id);
    },
  };
}
