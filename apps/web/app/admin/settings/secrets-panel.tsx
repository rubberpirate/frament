"use client";

import { useCallback, useEffect, useState } from "react";

type ApiError = { error: { code: string; message?: string; details?: { message: string }[] } };

// Deliberately not hidden for analysts: the server's 403 is the real control, and the UI just shows it.
export function SecretsPanel({ orgId }: { orgId: string }) {
  const url = `/api/orgs/${orgId}/secrets`;
  const [names, setNames] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(url);
    if (res.ok) setNames(((await res.json()) as { names: string[] }).names);
    else setMessage(describe(res.status, (await res.json()) as ApiError));
  }, [url]);

  useEffect(() => {
    load();
  }, [load]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const res = await fetch(url, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: form.get("name"), value: form.get("value") }),
    });
    if (!res.ok) return setMessage(describe(res.status, (await res.json()) as ApiError));
    setMessage(`Saved "${form.get("name")}".`);
    formEl.reset();
    load();
  }

  return (
    <div className="stack">
      <ul>{names.length ? names.map((n) => <li key={n}>{n}</li>) : <li>No secrets yet.</li>}</ul>
      <form onSubmit={onSubmit} className="row">
        <input name="name" placeholder="name, e.g. crm_token" required />
        <input name="value" type="password" placeholder="value" required autoComplete="off" />
        <button type="submit">Save</button>
      </form>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function describe(status: number, body: ApiError): string {
  const detail = body.error.details?.map((i) => i.message).join(", ") ?? body.error.message ?? "";
  return `${status} ${body.error.code}${detail ? `: ${detail}` : ""}`;
}
