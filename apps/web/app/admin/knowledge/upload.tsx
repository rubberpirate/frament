"use client";

import { useState } from "react";

export function KnowledgeUpload({ collections }: { collections: { id: string; name: string }[] }) {
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const res = await fetch("/api/admin/knowledge", { method: "POST", body: form });
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
      status?: string;
    } | null;
    setMessage(res.ok ? `Uploaded (${body?.status ?? "queued"})` : (body?.error?.message ?? "Upload failed"));
  }

  return (
    <form onSubmit={onSubmit}>
      <strong>Upload</strong>
      <select name="collectionId" required>
        {collections.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input name="file" type="file" required />
      <button type="submit">Upload</button>
      {message && <p>{message}</p>}
    </form>
  );
}
