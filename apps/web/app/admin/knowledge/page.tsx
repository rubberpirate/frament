import { can, createFsBlobStore, knowledgeRepo } from "@repo/core";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { CreateCollection } from "./create-collection";
import { KnowledgeUpload } from "./upload";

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
      <h2>Collections</h2>
      <ul>
        {collections.map((c) => (
          <li key={c.id}>
            {c.name} ({c.slug})
          </li>
        ))}
      </ul>
      {can(ctx, "knowledge:manage") && (
        <>
          <CreateCollection />
          <KnowledgeUpload collections={collections} />
        </>
      )}
      <h2>Documents</h2>
      <table>
        <thead>
          <tr>
            <th>Collection</th>
            <th>Document</th>
            <th>Status</th>
            <th>Chunks</th>
            <th>Error</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((d) => (
            <tr key={`${d.collection}-${d.sourcePath}-${d.createdAt.toISOString()}`}>
              <td>{d.collection}</td>
              <td>{d.title}</td>
              <td>{d.status}</td>
              <td>{d.chunkCount}</td>
              <td>{d.error ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
