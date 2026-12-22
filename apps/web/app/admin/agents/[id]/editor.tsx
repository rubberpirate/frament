"use client";

import { useState } from "react";

export function AgentEditor({ agentId, config }: { agentId: string; config: unknown }) {
  const [text, setText] = useState(JSON.stringify(config, null, 2));
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    setMessage(null);
    try {
      const res = await fetch("/api/studio/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId, config: JSON.parse(text) }),
      });
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!res.ok) throw new Error(body?.error?.message ?? "Could not save the draft");
      setMessage("Draft saved. Live traffic is unchanged until you publish a new version.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the draft");
    }
  }

  return (
    <>
      <label>
        Config JSON
        <textarea
          rows={24}
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ width: "100%" }}
        />
      </label>
      <button type="button" onClick={save}>
        Save draft
      </button>
      {message && <p>{message}</p>}
    </>
  );
}
