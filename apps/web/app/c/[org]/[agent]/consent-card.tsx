"use client";

import { type FormEvent, useState } from "react";
import styles from "./chat.module.css";

type Props = {
  api: string;
  conversationId: string;
  reason: string;
  consentText: string;
  onAnswered: (decision: "granted" | "declined") => void;
};

/**
 * Human-in-the-loop consent. Contact details go straight from this form to the server and are never typed into
 * the chat, so the model can't invent or alter them, and consent exists only if the visitor clicks.
 */
export function ConsentCard({ api, conversationId, reason, consentText, onAnswered }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(body: object, decision: "granted" | "declined") {
    setBusy(true);
    setError(null);
    const res = await fetch(`${api}/consent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId, ...body }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) return onAnswered(decision);
    const payload = (await res?.json().catch(() => null)) as {
      error?: { message?: string; details?: { path: string; message: string }[] };
    } | null;
    const field = payload?.error?.details?.[0];
    setError(
      field ? `${field.path.replace("contact.", "")}: ${field.message}` : "Could not save. Please try again.",
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    answer(
      {
        decision: "granted",
        contact: {
          name: value("name"),
          email: value("email"),
          company: value("company") || null,
          designation: value("designation") || null,
        },
      },
      "granted",
    );
  }

  return (
    <form className={styles.consent} onSubmit={submit}>
      <p className={styles.consentReason}>{reason}</p>
      <div className={styles.consentGrid}>
        <label>
          Name
          <input name="name" required maxLength={120} autoComplete="name" />
        </label>
        <label>
          Work email
          <input name="email" type="email" required maxLength={254} autoComplete="email" />
        </label>
        <label>
          Company <span className={styles.optional}>optional</span>
          <input name="company" maxLength={160} autoComplete="organization" />
        </label>
        <label>
          Role <span className={styles.optional}>optional</span>
          <input name="designation" maxLength={120} autoComplete="organization-title" />
        </label>
      </div>
      <p className={styles.consentText}>{consentText}</p>
      {error && (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      )}
      <div className={styles.consentActions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          I agree, share my details
        </button>
        <button
          type="button"
          className={styles.ghost}
          disabled={busy}
          onClick={() => answer({ decision: "declined" }, "declined")}
        >
          No thanks
        </button>
      </div>
    </form>
  );
}
