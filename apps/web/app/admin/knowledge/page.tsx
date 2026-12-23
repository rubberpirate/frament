import { can, createFsBlobStore, knowledgeRepo } from "@repo/core";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { PageHead } from "../page-head";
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
      <PageHead title="Knowledge" lede="Documents your agents can answer from." />
      <ul className="collectionGrid">
        {collections.map((c) => (
          <li key={c.id} className="collectionCard">
            <b>{c.name}</b>
            <span>{c.slug}</span>
          </li>
        ))}
      </ul>
      {can(ctx, "knowledge:manage") && (
        <div className="toolbar">
          <KnowledgeUpload collections={collections} />
          <CreateCollection />
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>Document</th>
            <th>Collection</th>
            <th>Status</th>
            <th>Chunks</th>
            <th>Error</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((d) => (
            <tr key={`${d.collection}-${d.sourcePath}-${d.createdAt.toISOString()}`}>
              <td>{d.title}</td>
              <td>{d.collection}</td>
              <td>
                <span className="badge" data-tone={d.status === "ready" ? "ok" : "warn"}>
                  {d.status === "ready" ? "Ready" : d.status}
                </span>
              </td>
              <td className="num">{d.chunkCount}</td>
              <td>{d.error ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
