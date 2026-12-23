"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function KnowledgeUpload({ collections }: { collections: { id: string; name: string }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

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
    setMessage(`Uploaded ${count} file${count === 1 ? "" : "s"} (${body?.status ?? "queued"})`);
    formEl.reset();
    router.refresh();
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
      <input
        name="file"
        type="file"
        multiple
        required
        accept=".md,.markdown,.txt,.pdf,text/markdown,text/plain,application/pdf"
      />
      <button type="submit" disabled={pending}>
        {pending ? "Uploading…" : "Upload"}
      </button>
      {message && <p>{message}</p>}
    </form>
  );
}
