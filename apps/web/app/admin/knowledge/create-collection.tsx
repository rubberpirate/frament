"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateCollection({ onCreated }: { onCreated: (id: string, name: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "");
    const res = await fetch("/api/admin/knowledge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: form.get("slug"), name }),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
      id?: string;
      name?: string;
    } | null;
    if (!res.ok || !body?.id) {
      setMessage(body?.error?.message ?? "Could not create the collection");
      return;
    }
    setMessage(`Created ${body.name ?? name}. Upload files into it next.`);
    formEl.reset();
    setOpen(false);
    onCreated(body.id, body.name ?? name);
    router.refresh();
  }

  if (!open) {
    return (
      <div>
        <button type="button" className="signOut" onClick={() => setOpen(true)}>
          New collection
        </button>
        {message && <p>{message}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <input name="name" required placeholder="Employee handbook" />
      <input name="slug" required placeholder="employee-handbook" />
      <button type="submit">Create collection</button>
      <button type="button" className="signOut" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {message && <p>{message}</p>}
    </form>
  );
}
