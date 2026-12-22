"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isTextUIPart, type UIMessage } from "ai";
import { type FormEvent, useEffect, useState } from "react";
import styles from "./studio.module.css";

type AgentOption = { id: string; slug: string; name: string };
type Draft = { id: string; slug: string; revision: number; config: unknown };

const textOf = (m: UIMessage) =>
  m.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join("");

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

  return (
    <div className={styles.layout}>
      <aside>
        <h1>Studio</h1>
        <p>Describe the agent you want. The Studio saves a draft; publishing still needs evaluation.</p>
        <button type="button" onClick={() => open("new")}>
          New agent
        </button>
        <ul>
          {agents.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => open(a.id)}>
                {a.name}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {conversationId && agentId && (
        <Builder
          key={conversationId}
          conversationId={conversationId}
          agentId={agentId === "new" ? null : agentId}
          onDraft={setDraft}
        />
      )}
      <section>
        <h2>Draft</h2>
        {draft ? (
          <>
            <p>
              {draft.slug} · revision {draft.revision}
            </p>
            <pre className={styles.config}>{JSON.stringify(draft.config, null, 2)}</pre>
            <button type="button" onClick={() => setPlaygroundId(crypto.randomUUID())}>
              Test in playground
            </button>
            {playgroundId && (
              <Playground key={playgroundId} conversationId={playgroundId} agentId={draft.id} />
            )}
          </>
        ) : (
          <p>The saved draft appears here after the Studio writes it.</p>
        )}
      </section>
    </div>
  );
}

function Builder(props: {
  conversationId: string;
  agentId: string | null;
  onDraft: (draft: Draft | null) => void;
}) {
  const { messages, sendMessage, status } = useChat({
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
      <ol>
        {messages.map((m) => (
          <li key={m.id} data-role={m.role}>
            {textOf(m)}
          </li>
        ))}
      </ol>
      <Composer
        disabled={status !== "ready"}
        onSend={(text) => sendMessage({ text })}
        placeholder="Create a support agent that answers product questions…"
      />
    </section>
  );
}

function Playground({ conversationId, agentId }: { conversationId: string; agentId: string }) {
  const { messages, sendMessage, status } = useChat({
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
  return (
    <div className={styles.chat}>
      <h3>Playground</h3>
      <ol>
        {messages.map((m) => (
          <li key={m.id} data-role={m.role}>
            {textOf(m)}
          </li>
        ))}
      </ol>
      <Composer
        disabled={status !== "ready"}
        onSend={(text) => sendMessage({ text })}
        placeholder="Ask the draft…"
      />
    </div>
  );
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
