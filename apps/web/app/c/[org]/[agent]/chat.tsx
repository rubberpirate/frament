"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import styles from "./chat.module.css";
import { ConsentCard } from "./consent-card";
import { normalizeCitations, RichText } from "./rich-text";

type Props = {
  name: string;
  consentText: string;
  org?: string;
  agent?: string;
  /** When set, the chat talks to the draft playground instead of the live published agent. */
  playgroundAgentId?: string;
  onClose?: () => void;
};
type Outcome = { ok: true; data: unknown } | { ok: false; error: { code: string; message: string } };
type Source = { ref: number; source: string };

const MAX_CHARS = 4000;
const textOf = (m: UIMessage) =>
  m.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join("");

function chatApi(props: Props) {
  return props.playgroundAgentId ? "/api/studio/playground" : `/api/chat/${props.org}/${props.agent}`;
}

/** Loads (or starts) this tab's conversation, then mounts the chat. "New chat" swaps the conversation id. */
export function Chat(props: Props) {
  const api = chatApi(props);
  const storageKey = props.playgroundAgentId ? null : `chat:${props.org}/${props.agent}`;
  const [session, setSession] = useState<{ id: string; messages: UIMessage[] } | null>(null);

  useEffect(() => {
    if (!storageKey) {
      setSession({ id: crypto.randomUUID(), messages: [] });
      return;
    }
    const id = sessionStorage.getItem(storageKey);
    if (!id) {
      const fresh = crypto.randomUUID();
      sessionStorage.setItem(storageKey, fresh);
      setSession({ id: fresh, messages: [] });
      return;
    }
    fetch(`${api}?conversationId=${id}`)
      .then((res) => (res.ok ? res.json() : { messages: [] }))
      .then((body: { messages: UIMessage[] }) => setSession({ id, messages: body.messages }))
      .catch(() => setSession({ id, messages: [] }));
  }, [api, storageKey]);

  function newChat() {
    const fresh = crypto.randomUUID();
    if (storageKey) sessionStorage.setItem(storageKey, fresh);
    setSession({ id: fresh, messages: [] });
  }

  return (
    <div className={props.onClose ? `${styles.page} ${styles.popup}` : styles.page}>
      <header className={styles.header}>
        <div>
          <h1>{props.name}</h1>
          <p>AI assistant · answers cite their sources</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghost} onClick={newChat} disabled={!session}>
            New chat
          </button>
          {props.onClose && (
            <button type="button" className={styles.ghost} onClick={props.onClose}>
              Close
            </button>
          )}
        </div>
      </header>
      {session ? (
        <Conversation
          key={session.id}
          {...props}
          api={api}
          conversationId={session.id}
          initial={session.messages}
        />
      ) : (
        <div className={styles.thread} aria-busy="true" />
      )}
    </div>
  );
}

function Conversation(props: Props & { api: string; conversationId: string; initial: UIMessage[] }) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: props.api,
        // The server keeps the history; only the new message is sent, with its id as the idempotency key.
        prepareSendMessagesRequest: ({ id, messages }) => {
          const last = messages[messages.length - 1];
          return {
            body: {
              conversationId: id,
              ...(props.playgroundAgentId ? { agentId: props.playgroundAgentId } : {}),
              message: { id: last?.id, text: last ? textOf(last) : "" },
            },
          };
        },
      }),
    [props.api, props.playgroundAgentId],
  );
  const { messages, sendMessage, setMessages, status, error, clearError } = useChat({
    id: props.conversationId,
    messages: props.initial,
    transport,
  });
  const [input, setInput] = useState("");
  const [answered, setAnswered] = useState<Set<string>>(new Set());
  const bottom = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-runs on new content to keep the latest message in view.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    clearError();
    sendMessage({ text: trimmed });
    setInput("");
  }

  function retry() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    // Resend as a new message: the failed one already used its id (the server's idempotency key).
    const index = messages.lastIndexOf(lastUser);
    setMessages(messages.slice(0, index));
    clearError();
    sendMessage({ text: textOf(lastUser) });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send(input);
    }
  }

  function onConsent(toolCallId: string, decision: "granted" | "declined") {
    setAnswered((prev) => new Set(prev).add(toolCallId));
    send(
      decision === "granted"
        ? "I've shared my contact details."
        : "No thanks, I'd rather not share my details.",
    );
  }

  const lastId = messages[messages.length - 1]?.id;
  const unanswered = messages.at(-1)?.role === "user" && !busy;

  return (
    <>
      <div className={styles.thread} aria-live="polite">
        {messages.length === 0 && (
          <div className={styles.empty}>
            <h2>How can we help?</h2>
            <p>Ask a question. Answers come from published documentation and show their sources.</p>
          </div>
        )}
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className={styles.user}>
              {textOf(m)}
            </div>
          ) : (
            <AssistantMessage
              key={m.id}
              message={m}
              isLast={m.id === lastId}
              answered={answered}
              consentFor={(toolCallId, reason) => (
                <ConsentCard
                  api={props.api}
                  conversationId={props.conversationId}
                  reason={reason}
                  consentText={props.consentText}
                  onAnswered={(decision) => onConsent(toolCallId, decision)}
                />
              )}
            />
          ),
        )}
        {status === "submitted" && <div className={styles.thinking}>Thinking…</div>}
        {(error || unanswered) && (
          <div className={styles.errorBox} role="alert">
            <span>{error ? friendlyError(error) : "The last reply was interrupted."}</span>
            <button type="button" className={styles.ghost} onClick={retry}>
              Try again
            </button>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form className={styles.composer} onSubmit={onSubmit}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value.slice(0, MAX_CHARS))}
          onKeyDown={onKeyDown}
          placeholder="Ask a question…"
          rows={1}
          aria-label="Message"
        />
        <button type="submit" className={styles.primary} disabled={busy || !input.trim()}>
          Send
        </button>
      </form>
    </>
  );
}

function AssistantMessage(props: {
  message: UIMessage;
  isLast: boolean;
  answered: Set<string>;
  consentFor: (toolCallId: string, reason: string) => React.ReactNode;
}) {
  const sources: Source[] = [];
  const blocks: React.ReactNode[] = [];
  let working: string | null = null;

  for (const [i, part] of props.message.parts.entries()) {
    if (isTextUIPart(part) && part.text.trim()) {
      blocks.push(
        <div key={`t${i}`} className={styles.text}>
          <RichText text={part.text} />
        </div>,
      );
      continue;
    }
    if (!isToolUIPart(part)) continue;
    const name = getToolName(part);
    if (part.state !== "output-available") {
      if (part.state !== "output-error")
        working = name === "knowledge_search" ? "Searching the knowledge base…" : "Working…";
      continue;
    }
    const outcome = part.output as Outcome;
    if (!outcome?.ok) continue;
    const data = outcome.data as Record<string, unknown>;
    if (name === "knowledge_search") {
      sources.push(...((data.results as Source[] | undefined) ?? []));
    } else if (name === "sales_request_contact_consent" && data.status === "form_shown") {
      if (props.isLast && !props.answered.has(part.toolCallId)) {
        blocks.push(<div key={`c${i}`}>{props.consentFor(part.toolCallId, String(data.reason ?? ""))}</div>);
      }
    } else if (name === "sales_save_lead") {
      blocks.push(
        <p key={`l${i}`} className={styles.notice}>
          ✓ Your details were passed to the team.
        </p>,
      );
    } else if (name === "support_escalate") {
      blocks.push(
        <p key={`e${i}`} className={styles.notice}>
          ↗ Handed over to a person on the team. They will follow up on this conversation.
        </p>,
      );
    }
  }

  const text = props.message.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join(" ");
  const cited = new Set([...normalizeCitations(text).matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const shown = sources.filter((s) => cited.has(s.ref));

  return (
    <div className={styles.assistant}>
      {blocks}
      {working && props.isLast && blocks.length === 0 && <div className={styles.thinking}>{working}</div>}
      {shown.length > 0 && (
        <ol className={styles.sources} aria-label="Sources">
          {shown.map((s) => (
            <li key={s.ref}>
              <span className={styles.cite}>{s.ref}</span> {s.source}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function friendlyError(error: Error): string {
  try {
    const body = JSON.parse(error.message) as { error?: { code?: string; message?: string } };
    if (body.error?.code === "VALIDATION_FAILED") return body.error.message ?? "That message can't be sent.";
    if (body.error?.code === "CONFLICT") return "That message was already sent.";
    if (body.error?.code === "RATE_LIMITED") return "You're sending messages quickly. Please wait a moment.";
  } catch {}
  return "The assistant couldn't answer just now.";
}
