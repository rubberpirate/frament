"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateCollection() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const res = await fetch("/api/admin/knowledge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: form.get("slug"), name: form.get("name") }),
    });
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    if (!res.ok) {
      setMessage(body?.error?.message ?? "Could not create the collection");
      return;
    }
    setMessage("Collection created.");
    formEl.reset();
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" className="signOut" onClick={() => setOpen(true)}>
        New collection
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <input name="name" required placeholder="Sales playbook" />
      <input name="slug" required placeholder="sales-playbook" />
      <button type="submit">Create collection</button>
      <button type="button" className="signOut" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {message && <p>{message}</p>}
    </form>
  );
}
