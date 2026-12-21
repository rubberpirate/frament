import { sql } from "drizzle-orm";
import { customType, index, integer, pgTable, text, timestamp, unique, vector } from "drizzle-orm/pg-core";
import { organization } from "../identity/auth.schema.ts";
import { EMBED_DIMS } from "../inference/embeddings.ts";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const orgId = () =>
  text("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

export const knowledgeCollection = pgTable(
  "knowledge_collection",
  {
    id: id(),
    orgId: orgId(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique("knowledge_collection_org_slug").on(t.orgId, t.slug)],
);

/** A logical document (e.g. "pricing.md"). Its content lives in immutable versions. */
export const document = pgTable(
  "document",
  {
    id: id(),
    orgId: orgId(),
    collectionId: text("collection_id")
      .notNull()
      .references(() => knowledgeCollection.id, { onDelete: "cascade" }),
    sourcePath: text("source_path").notNull(),
    title: text("title").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique("document_collection_path").on(t.collectionId, t.sourcePath)],
);

export const DOCUMENT_STATUSES = ["pending", "processing", "ready", "failed"] as const;

/**
 * Immutable snapshot of a document's content. Re-uploading identical content reuses the existing version
 * (unique content hash), so ingestion is idempotent. Published agent versions pin version ids.
 */
export const documentVersion = pgTable(
  "document_version",
  {
    id: id(),
    orgId: orgId(),
    documentId: text("document_id")
      .notNull()
      .references(() => document.id, { onDelete: "cascade" }),
    contentHash: text("content_hash").notNull(),
    blobKey: text("blob_key").notNull(),
    mimeType: text("mime_type").notNull(),
    status: text("status", { enum: DOCUMENT_STATUSES }).notNull().default("pending"),
    error: text("error"),
    chunkCount: integer("chunk_count").notNull().default(0),
    embeddingModel: text("embedding_model"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique("document_version_doc_hash").on(t.documentId, t.contentHash)],
);

export const chunk = pgTable(
  "chunk",
  {
    id: id(),
    orgId: orgId(),
    documentVersionId: text("document_version_id")
      .notNull()
      .references(() => documentVersion.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    headingPath: text("heading_path").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: EMBED_DIMS }).notNull(),
    // Keyword index over heading + content, maintained by Postgres itself.
    tsv: tsvector("tsv")
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('english', heading_path || ' ' || content)`),
  },
  (t) => [
    index("chunk_version_idx").on(t.documentVersionId),
    index("chunk_org_idx").on(t.orgId),
    index("chunk_embedding_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("chunk_tsv_gin").using("gin", t.tsv),
  ],
);
