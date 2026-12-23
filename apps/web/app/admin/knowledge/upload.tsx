"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function KnowledgeUpload({
  collections,
  collectionId,
  onCollectionChange,
}: {
  collections: { id: string; name: string }[];
  collectionId: string;
  onCollectionChange: (id: string) => void;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const selected = collections.find((collection) => collection.id === collectionId);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setPending(true);
    const res = await fetch("/api/admin/knowledge", { method: "POST", body: form });
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
      count?: number;
      status?: string;
    } | null;
    setPending(false);
    if (!res.ok) {
      setMessage(body?.error?.message ?? "Upload failed");
      return;
    }
    const count = body?.count ?? 1;
    const into = selected?.name ?? "the collection";
    setMessage(
      body?.status === "ready"
        ? `Accepted ${count} file${count === 1 ? "" : "s"} into ${into}. Already Ready.`
        : `Accepted ${count} file${count === 1 ? "" : "s"} into ${into}. Check Status until each row is Ready.`,
    );
    const fileInput = formEl.querySelector('input[type="file"]');
    if (fileInput instanceof HTMLInputElement) fileInput.value = "";
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit}>
      <label>
        Upload into
        <select
          name="collectionId"
          required
          value={collectionId}
          onChange={(e) => onCollectionChange(e.target.value)}
          disabled={collections.length === 0}
        >
          <option value="">
            {collections.length === 0 ? "Create a collection first" : "Choose a collection"}
          </option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <input
        name="file"
        type="file"
        multiple
        required
        disabled={!collectionId}
        accept=".md,.markdown,.txt,.pdf,text/markdown,text/plain,application/pdf"
      />
      <button type="submit" disabled={pending || !collectionId}>
        {pending ? "Uploading…" : "Upload"}
      </button>
      {message && <p>{message}</p>}
    </form>
  );
}
