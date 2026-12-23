"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreateCollection } from "./create-collection";
import { documentStatusLabel, documentStatusTone, isDocumentBusy } from "./status";
import { KnowledgeUpload } from "./upload";

type Collection = { id: string; slug: string; name: string };
type DocumentRow = {
  collection: string;
  title: string;
  sourcePath: string;
  status: string;
  error: string | null;
  chunkCount: number;
  createdAt: string;
};

export function KnowledgeAdmin({
  collections,
  documents,
  canManage,
}: {
  collections: Collection[];
  documents: DocumentRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [collectionId, setCollectionId] = useState("");
  const names = new Map(collections.map((collection) => [collection.slug, collection.name]));
  const ready = documents.filter((document) => document.status === "ready").length;
  const busy = documents.filter((document) => isDocumentBusy(document.status)).length;
  const failed = documents.filter((document) => document.status === "failed").length;

  useEffect(() => {
    if (busy === 0) return;
    const timer = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(timer);
  }, [busy, router]);

  return (
    <>
      <ul className="collectionGrid">
        {collections.map((collection) => (
          <li key={collection.id} className="collectionCard">
            <b>{collection.name}</b>
            <span>{collection.slug}</span>
          </li>
        ))}
      </ul>
      {canManage && (
        <div className="toolbar">
          <KnowledgeUpload
            collections={collections}
            collectionId={collectionId}
            onCollectionChange={setCollectionId}
          />
          <CreateCollection onCreated={(id) => setCollectionId(id)} />
        </div>
      )}
      <p className="lede">
        {documents.length === 0
          ? "No documents yet. Create a collection, choose it under Upload into, then upload files."
          : `${ready} ready · ${busy} processing · ${failed} failed`}
      </p>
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
          {documents.length === 0 ? (
            <tr>
              <td colSpan={5}>No documents uploaded yet.</td>
            </tr>
          ) : (
            documents.map((document) => (
              <tr key={`${document.collection}-${document.sourcePath}-${document.createdAt}`}>
                <td>{document.title}</td>
                <td>{names.get(document.collection) ?? document.collection}</td>
                <td>
                  <span className="badge" data-tone={documentStatusTone(document.status)}>
                    {documentStatusLabel(document.status)}
                  </span>
                </td>
                <td className="num">{document.chunkCount}</td>
                <td>{document.error ?? "—"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </>
  );
}
