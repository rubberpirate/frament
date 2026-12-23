"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import styles from "./studio.module.css";

type AgentOption = { id: string; slug: string; name: string };
type Version = { id: string; number: number; status: string; live: boolean };
type Draft = {
  id: string;
  slug: string;
  revision: number;
  config: unknown;
  evalCases?: unknown[];
  live?: { number: number; config: unknown } | null;
  versions?: Version[];
  collections?: { slug: string; name: string }[];
};

const textOf = (m: UIMessage) =>
  m.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join("");

async function readError(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? `Request failed (${res.status})`;
}

export function Studio({ agents }: { agents: AgentOption[] }) {
  const [agentId, setAgentId] = useState<string | "new" | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [playgroundId, setPlaygroundId] = useState<string | null>(null);

  function open(next: string) {
    setAgentId(next);
    setDraft(null);
    setPlaygroundId(null);
    setConversationId(crypto.randomUUID());
    if (next !== "new") {
      fetch(`/api/studio/draft?agentId=${next}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((body: Draft | null) => setDraft(body))
        .catch(() => undefined);
    }
  }

  const latest = draft?.versions?.[0];
  const stage = draft?.live
    ? "published"
    : latest?.status === "approved"
      ? "approval"
      : latest && ["evaluating", "eval_passed", "eval_failed"].includes(latest.status)
        ? "evaluation"
        : latest
          ? "candidate"
          : draft
            ? "draft"
            : null;

  return (
    <div className={styles.page}>
      <h1>Studio</h1>
      <p className="lede">Describe the agent you want. Publishing still needs evaluation.</p>
      <div className="pills">
        <button type="button" aria-pressed={agentId === "new"} onClick={() => open("new")}>
          + New agent
        </button>
        {agents.map((a) => (
          <button key={a.id} type="button" aria-pressed={agentId === a.id} onClick={() => open(a.id)}>
            {a.name}
          </button>
        ))}
      </div>
      {stage && (
        <ol className="steps">
          {(["draft", "candidate", "evaluation", "approval", "published"] as const).map((step) => (
            <li
              key={step}
              data-state={
                step === stage
                  ? "current"
                  : ["draft", "candidate", "evaluation", "approval", "published"].indexOf(step) <
                      ["draft", "candidate", "evaluation", "approval", "published"].indexOf(stage)
                    ? "done"
                    : "todo"
              }
            >
              {step === "approval" && latest ? `Approval v${latest.number}` : labelStep(step)}
            </li>
          ))}
        </ol>
      )}
      <div className={styles.layout}>
        {conversationId && agentId ? (
          <Builder
            key={conversationId}
            conversationId={conversationId}
            agentId={agentId === "new" ? null : agentId}
            onDraft={setDraft}
          />
        ) : (
          <section className={styles.chat}>
            <h2>Builder</h2>
            <p>Choose an agent, or start a new one.</p>
          </section>
        )}
        <section>
          <h2>Draft</h2>
          {draft ? (
            <DraftPanel
              draft={draft}
              onDraft={setDraft}
              onPlayground={() => setPlaygroundId(crypto.randomUUID())}
            >
              {playgroundId && (
                <Playground key={playgroundId} conversationId={playgroundId} agentId={draft.id} />
              )}
            </DraftPanel>
          ) : (
            <p>The saved draft appears here after the Studio writes it.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function labelStep(step: string) {
  return step[0]?.toUpperCase() + step.slice(1);
}

function DraftPanel(props: {
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onPlayground: () => void;
  children: ReactNode;
}) {
  const { draft } = props;
  const [configText, setConfigText] = useState(JSON.stringify(draft.config, null, 2));
  const [casesText, setCasesText] = useState(JSON.stringify(draft.evalCases ?? [], null, 2));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setConfigText(JSON.stringify(draft.config, null, 2));
    setCasesText(JSON.stringify(draft.evalCases ?? [], null, 2));
  }, [draft]);

  async function reload() {
    const res = await fetch(`/api/studio/draft?agentId=${draft.id}`);
    if (res.ok) props.onDraft((await res.json()) as Draft);
  }

  async function saveConfig() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/studio/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: draft.id, config: JSON.parse(configText) }),
      });
      if (!res.ok) throw new Error(await readError(res));
      await reload();
      setMessage("Draft saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the draft");
    } finally {
      setBusy(false);
    }
  }

  async function saveCases() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/studio/draft", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: draft.id, cases: JSON.parse(casesText) }),
      });
      if (!res.ok) throw new Error(await readError(res));
      await reload();
      setMessage("Eval cases saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save eval cases");
    } finally {
      setBusy(false);
    }
  }

  async function release(action: string, versionId?: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/releases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, agentId: draft.id, versionId }),
      });
      if (!res.ok) throw new Error(await readError(res));
      await reload();
      setMessage(`${action} ok`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `${action} failed`);
    } finally {
      setBusy(false);
    }
  }

  async function runEval(versionId: string) {
    setBusy(true);
    setMessage("Evaluation started. This can take several minutes.");
    try {
      const res = await fetch("/api/admin/evals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: draft.id, versionId }),
      });
      if (!res.ok) throw new Error(await readError(res));
      for (let i = 0; i < 180; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const poll = await fetch(`/api/admin/evals?versionId=${versionId}`);
        const body = (await poll.json()) as { run?: { status: string; passed?: number; total?: number } };
        if (body.run && body.run.status !== "running") {
          await reload();
          setMessage(
            body.run.status === "completed"
              ? `Eval finished: ${body.run.passed}/${body.run.total} passed`
              : "Eval errored",
          );
          return;
        }
      }
      setMessage("Eval is still running. Refresh later.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Eval failed");
    } finally {
      setBusy(false);
    }
  }

  const liveKeys = draft.live ? Object.keys(draft.live.config as object) : [];
  const draftKeys = Object.keys(draft.config as object);
  const diffKeys = [...new Set([...liveKeys, ...draftKeys])].filter((key) => {
    const live = draft.live ? (draft.live.config as Record<string, unknown>)[key] : undefined;
    const next = (draft.config as Record<string, unknown>)[key];
    return JSON.stringify(live) !== JSON.stringify(next);
  });

  const config = draft.config as {
    audience?: string;
    skills?: { id: string; version: number }[];
    tools?: { id: string; version: number }[];
    knowledge?: { collectionIds?: string[]; topK?: number; requireCitations?: boolean };
  };

  return (
    <>
      <p>
        {draft.slug} · revision {draft.revision}
        {draft.live ? ` · live v${draft.live.number}` : " · not published"}
      </p>
      <dl className={styles.summary}>
        <div>
          <dt>Audience</dt>
          <dd>{config.audience ? config.audience[0]?.toUpperCase() + config.audience.slice(1) : "—"}</dd>
        </div>
        <div>
          <dt>Skill</dt>
          <dd>{config.skills?.map((s) => `${s.id} v${s.version}`).join(", ") || "—"}</dd>
        </div>
        <div>
          <dt>Tools</dt>
          <dd>{config.tools?.map((t) => t.id).join(", ") || "from skills"}</dd>
        </div>
        <div>
          <dt>Knowledge</dt>
          <dd>
            {(config.knowledge?.collectionIds ?? []).join(", ") || "—"}
            {config.knowledge?.topK ? `, top ${config.knowledge.topK}` : ""}
            {config.knowledge?.requireCitations ? ", citations required" : ""}
          </dd>
        </div>
      </dl>
      {draft.live && (
        <div>
          <p>Diff vs live: {diffKeys.length === 0 ? "no top-level changes" : diffKeys.join(", ")}</p>
          {diffKeys.map((key) => (
            <details key={key}>
              <summary>{key}</summary>
              <pre>
                {JSON.stringify(
                  {
                    live: (draft.live?.config as Record<string, unknown> | undefined)?.[key],
                    draft: (draft.config as Record<string, unknown>)[key],
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          ))}
        </div>
      )}
      {draft.collections && draft.collections.length > 0 && (
        <fieldset>
          <legend>Knowledge collections</legend>
          {draft.collections.map((collection) => {
            const selected = (
              (draft.config as { knowledge?: { collectionIds?: string[] } }).knowledge?.collectionIds ?? []
            ).includes(collection.slug);
            return (
              <label key={collection.slug}>
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={busy}
                  onChange={() => {
                    const config = structuredClone(draft.config) as {
                      knowledge?: { collectionIds?: string[] };
                    };
                    const current = new Set(config.knowledge?.collectionIds ?? []);
                    if (current.has(collection.slug)) current.delete(collection.slug);
                    else current.add(collection.slug);
                    config.knowledge = { ...config.knowledge, collectionIds: [...current] };
                    setConfigText(JSON.stringify(config, null, 2));
                    props.onDraft({ ...draft, config });
                  }}
                />
                {collection.name} ({collection.slug})
              </label>
            );
          })}
          <p>Tick a collection, then Save draft.</p>
        </fieldset>
      )}
      <details>
        <summary>Config JSON</summary>
        <textarea
          className={styles.config}
          rows={16}
          value={configText}
          onChange={(e) => setConfigText(e.target.value)}
        />
        <button type="button" disabled={busy} onClick={saveConfig}>
          Save draft
        </button>
      </details>
      <details>
        <summary>
          {(draft.evalCases?.length ?? 0) === 0
            ? "Eval cases: none yet"
            : `Eval cases: ${draft.evalCases?.length}`}
        </summary>
        <textarea
          className={styles.config}
          rows={10}
          value={casesText}
          onChange={(e) => setCasesText(e.target.value)}
        />
        <button type="button" disabled={busy} onClick={saveCases}>
          Save eval cases
        </button>
      </details>
      <div>
        <button type="button" className="signOut" onClick={props.onPlayground}>
          Test in playground
        </button>
        <button type="button" disabled={busy} onClick={() => release("candidate")}>
          Create candidate
        </button>
      </div>
      {draft.versions && draft.versions.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Version</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {draft.versions.map((v) => (
              <tr key={v.id}>
                <td>
                  v{v.number}
                  {v.live ? " live" : ""}
                </td>
                <td>{v.status}</td>
                <td>
                  {(v.status === "candidate" || v.status === "eval_failed" || v.status === "eval_passed") && (
                    <button type="button" disabled={busy} onClick={() => runEval(v.id)}>
                      Run eval
                    </button>
                  )}
                  {v.status === "eval_passed" && (
                    <button type="button" disabled={busy} onClick={() => release("approve", v.id)}>
                      Approve
                    </button>
                  )}
                  {v.status === "approved" && (
                    <button type="button" disabled={busy} onClick={() => release("publish", v.id)}>
                      Publish
                    </button>
                  )}
                  {(v.status === "published" || v.status === "rolled_back") && !v.live && (
                    <button type="button" disabled={busy} onClick={() => release("rollback", v.id)}>
                      Rollback
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {message && <p>{message}</p>}
      {props.children}
    </>
  );
}

function Builder(props: {
  conversationId: string;
  agentId: string | null;
  onDraft: (draft: Draft | null) => void;
}) {
  const { messages, sendMessage, status, error, clearError } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/studio",
      prepareSendMessagesRequest: ({ messages }) => {
        const last = messages.at(-1);
        return {
          body: {
            conversationId: props.conversationId,
            agentId: props.agentId,
            message: { id: last?.id, text: last ? textOf(last) : "" },
          },
        };
      },
    }),
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (status !== "ready") return;
    fetch(`/api/studio?conversationId=${props.conversationId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { draft: Draft | null } | null) => {
        if (body?.draft) props.onDraft(body.draft);
      })
      .catch(() => undefined);
  }, [status, props.conversationId, props.onDraft]);

  return (
    <section className={styles.chat}>
      <h2>Builder</h2>
      <ChatThread messages={messages} status={status} error={error} empty="Describe the agent you want." />
      <Composer
        disabled={busy}
        onSend={(text) => {
          clearError();
          sendMessage({ text });
        }}
        placeholder="Create a support agent that answers product questions…"
      />
    </section>
  );
}

function Playground({ conversationId, agentId }: { conversationId: string; agentId: string }) {
  const { messages, sendMessage, status, error, clearError } = useChat({
    transport: new DefaultChatTransport({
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
  });
  const busy = status === "submitted" || status === "streaming";
  return (
    <div className={styles.chat}>
      <h3>Playground</h3>
      <ChatThread messages={messages} status={status} error={error} empty="Ask the draft a question." />
      <Composer
        disabled={busy}
        onSend={(text) => {
          clearError();
          sendMessage({ text });
        }}
        placeholder="Ask the draft…"
      />
    </div>
  );
}

function ChatThread(props: {
  messages: UIMessage[];
  status: string;
  error: Error | undefined;
  empty: string;
}) {
  const busy = props.status === "submitted" || props.status === "streaming";
  const last = props.messages.at(-1);
  const working = workingLabel(props.status, last);
  const unanswered = last?.role === "user" && !busy;
  return (
    <ol aria-live="polite" aria-busy={busy}>
      {props.messages.length === 0 && !busy && <li className={styles.empty}>{props.empty}</li>}
      {props.messages.map((message) => {
        const text = textOf(message).trim();
        if (message.role !== "user" && !text) return null;
        return (
          <li key={message.id} data-role={message.role}>
            {text}
          </li>
        );
      })}
      {working && (
        <li className={styles.thinking} data-role="status">
          {working}
        </li>
      )}
      {(props.error || unanswered) && (
        <li className={styles.error} data-role="status" role="alert">
          {props.error?.message || "The last reply was interrupted. Send the message again."}
        </li>
      )}
    </ol>
  );
}

function workingLabel(status: string, last: UIMessage | undefined) {
  if (status === "submitted") return "Thinking…";
  if (status !== "streaming" || !last || last.role === "user")
    return status === "streaming" ? "Working…" : null;
  if (textOf(last).trim()) return null;
  const pendingTool = last.parts.find((part) => isToolUIPart(part) && part.state !== "output-available");
  if (!pendingTool || !isToolUIPart(pendingTool)) return "Working…";
  const name = getToolName(pendingTool);
  if (name === "studio_get_catalog") return "Reading the catalog…";
  if (name === "studio_create_agent" || name === "studio_update_draft") return "Saving the draft…";
  if (name === "knowledge_search") return "Searching the knowledge base…";
  return "Working…";
}

function Composer(props: { disabled: boolean; onSend: (text: string) => void; placeholder: string }) {
  const [text, setText] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || props.disabled) return;
    props.onSend(value);
    setText("");
  }
  return (
    <form onSubmit={submit}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={props.placeholder}
        disabled={props.disabled}
      />
      <button type="submit" disabled={props.disabled || !text.trim()}>
        Send
      </button>
    </form>
  );
}
