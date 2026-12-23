import { can, createFsBlobStore, knowledgeRepo } from "@repo/core";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { KnowledgeAdmin } from "./knowledge-admin";

export default async function KnowledgePage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const kb = knowledgeRepo(
    { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
    ctx,
  );
  const collections = await kb.listCollections();
  const documents = await kb.listDocuments();
  return (
    <>
      <h1>Knowledge</h1>
      <p className="lede">
        Create a collection, upload files into it, then wait until each document is Ready.
      </p>
      <KnowledgeAdmin
        collections={collections}
        documents={documents.map((document) => ({
          ...document,
          createdAt: document.createdAt.toISOString(),
        }))}
        canManage={can(ctx, "knowledge:manage")}
      />
    </>
  );
}
