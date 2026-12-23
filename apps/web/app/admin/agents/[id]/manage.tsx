"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { type FormEvent, useMemo, useState } from "react";

const textOf = (m: UIMessage) =>
  m.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join("");

async function readError(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? `Request failed (${res.status})`;
}

export function AgentManage(props: {
  agentId: string;
  config: unknown;
  evalCases: unknown[];
  collections: { slug: string; name: string }[];
}) {
  const [config, setConfig] = useState(props.config);
  const [configText, setConfigText] = useState(JSON.stringify(props.config, null, 2));
  const [casesText, setCasesText] = useState(JSON.stringify(props.evalCases, null, 2));
  const [message, setMessage] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [playgroundId, setPlaygroundId] = useState<string | null>(null);

  async function saveDraft() {
    setMessage(null);
    try {
      const parsed = JSON.parse(configText) as unknown;
      const res = await fetch("/api/studio/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: props.agentId, config: parsed }),
      });
      if (!res.ok) throw new Error(await readError(res));
      setConfig(parsed);
      setMessage("Draft saved. Live traffic is unchanged until you publish a new version.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the draft");
    }
  }

  async function saveCases() {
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
    }
  }

  const selected = new Set(
    (config as { knowledge?: { collectionIds?: string[] } }).knowledge?.collectionIds ?? [],
  );

  return (
    <>
      <div className="row">
        <button
          type="button"
          onClick={() => {
            setPlaygroundId(crypto.randomUUID());
            setTesting(true);
          }}
        >
          Test draft
        </button>
      </div>
      {testing && playgroundId ? <Playground conversationId={playgroundId} agentId={props.agentId} /> : null}

      {props.collections.length > 0 && (
        <fieldset>
          <legend>Knowledge collections</legend>
          {props.collections.map((collection) => (
            <label key={collection.slug}>
              <input
                type="checkbox"
                checked={selected.has(collection.slug)}
                onChange={() => {
                  const next = structuredClone(config) as { knowledge?: { collectionIds?: string[] } };
                  const ids = new Set(next.knowledge?.collectionIds ?? []);
                  if (ids.has(collection.slug)) ids.delete(collection.slug);
                  else ids.add(collection.slug);
                  next.knowledge = { ...next.knowledge, collectionIds: [...ids] };
                  setConfig(next);
                  setConfigText(JSON.stringify(next, null, 2));
                }}
              />
              {collection.name} ({collection.slug})
            </label>
          ))}
          <p>Tick a collection, then Save draft.</p>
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
      <button type="button" onClick={saveDraft}>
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
      <button type="button" onClick={saveCases}>
        Save eval cases
      </button>
      {message && <p>{message}</p>}
    </>
  );
}

function Playground({ conversationId, agentId }: { conversationId: string; agentId: string }) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/studio/playground",
        prepareSendMessagesRequest: ({ messages }) => {
          const last = messages.at(-1);
          return {
            body: {
              conversationId,
              agentId,
              message: { id: last?.id, text: last ? textOf(last) : "" },
            },
          };
        },
      }),
    [conversationId, agentId],
  );
  const { messages, sendMessage, status, error, clearError } = useChat({ transport });
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const working =
    status === "submitted"
      ? "Thinking…"
      : status === "streaming" && (!last || last.role === "user" || !textOf(last).trim())
        ? last?.parts.some((part) => isToolUIPart(part) && getToolName(part) === "knowledge_search")
          ? "Searching the knowledge base…"
          : "Working…"
        : null;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = String(form.get("message") ?? "").trim();
    if (!text || busy) return;
    clearError();
    sendMessage({ text });
    e.currentTarget.reset();
  }

  return (
    <section>
      <h2>Playground</h2>
      <p>This chats with the saved draft. Write tools stay in sandbox mode and do not touch live leads.</p>
      <ol aria-live="polite" aria-busy={busy}>
        {messages.map((m) => {
          const text = textOf(m).trim();
          if (m.role !== "user" && !text) return null;
          return (
            <li key={m.id}>
              <strong>{m.role}:</strong> {text}
            </li>
          );
        })}
        {working && <li className="thinking">{working}</li>}
        {(error || (last?.role === "user" && !busy)) && (
          <li className="thinking" role="alert">
            {error?.message || "The last reply was interrupted. Send the message again."}
          </li>
        )}
      </ol>
      <form onSubmit={onSubmit}>
        <input name="message" placeholder="Ask the draft…" disabled={busy} />
        <button type="submit" disabled={busy}>
          Send
        </button>
      </form>
    </section>
  );
}
