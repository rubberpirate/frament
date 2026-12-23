"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PlaygroundDialog } from "../../playground-dialog";

async function readError(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? `Request failed (${res.status})`;
}

export function AgentManage(props: {
  agentId: string;
  name: string;
  consentText: string;
  config: unknown;
  evalCases: unknown[];
  collections: { slug: string; name: string }[];
}) {
  const [config, setConfig] = useState(props.config);
  const [configText, setConfigText] = useState(JSON.stringify(props.config, null, 2));
  const [casesText, setCasesText] = useState(JSON.stringify(props.evalCases, null, 2));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const router = useRouter();

  async function saveConfig(next: unknown, previous = config) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/studio/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: props.agentId, config: next }),
      });
      if (!res.ok) throw new Error(await readError(res));
      setConfig(next);
      setConfigText(JSON.stringify(next, null, 2));
      setMessage("Draft saved. Live traffic is unchanged until you publish a new version.");
      router.refresh();
    } catch (error) {
      setConfig(previous);
      setConfigText(JSON.stringify(previous, null, 2));
      setMessage(error instanceof Error ? error.message : "Could not save the draft");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    try {
      await saveConfig(JSON.parse(configText) as unknown);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the draft");
    }
  }

  async function saveCases() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/studio/draft", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: props.agentId, cases: JSON.parse(casesText) }),
      });
      if (!res.ok) throw new Error(await readError(res));
      setMessage("Eval cases saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save eval cases");
    } finally {
      setBusy(false);
    }
  }

  const selected = new Set(
    (config as { knowledge?: { collectionIds?: string[] } }).knowledge?.collectionIds ?? [],
  );

  return (
    <>
      <div className="row">
        <button type="button" disabled={busy} onClick={() => setTesting(true)}>
          Test draft
        </button>
      </div>
      {testing ? (
        <PlaygroundDialog
          agentId={props.agentId}
          name={props.name}
          consentText={props.consentText}
          onClose={() => setTesting(false)}
        />
      ) : null}

      {props.collections.length > 0 && (
        <fieldset>
          <legend>Knowledge collections</legend>
          {props.collections.map((collection) => (
            <label key={collection.slug}>
              <input
                type="checkbox"
                checked={selected.has(collection.slug)}
                disabled={busy}
                onChange={() => {
                  const next = structuredClone(config) as { knowledge?: { collectionIds?: string[] } };
                  const ids = new Set(next.knowledge?.collectionIds ?? []);
                  if (ids.has(collection.slug)) ids.delete(collection.slug);
                  else ids.add(collection.slug);
                  next.knowledge = { ...next.knowledge, collectionIds: [...ids] };
                  setConfig(next);
                  setConfigText(JSON.stringify(next, null, 2));
                  void saveConfig(next, config);
                }}
              />
              {collection.name} ({collection.slug})
            </label>
          ))}
          <p>Ticking a collection saves the draft immediately.</p>
        </fieldset>
      )}

      <label>
        Config JSON
        <textarea
          rows={18}
          value={configText}
          onChange={(e) => setConfigText(e.target.value)}
          style={{ width: "100%" }}
        />
      </label>
      <button type="button" disabled={busy} onClick={saveDraft}>
        Save draft
      </button>

      <label>
        Eval cases JSON
        <textarea
          rows={10}
          value={casesText}
          onChange={(e) => setCasesText(e.target.value)}
          style={{ width: "100%" }}
        />
      </label>
      <button type="button" disabled={busy} onClick={saveCases}>
        Save eval cases
      </button>
      {message && <p>{message}</p>}
    </>
  );
}
