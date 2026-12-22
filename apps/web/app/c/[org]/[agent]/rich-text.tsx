import type { ReactNode } from "react";
import styles from "./chat.module.css";

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+\])/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((piece, i) => {
    const key = `${i}-${piece}`;
    if (piece.startsWith("**") && piece.endsWith("**"))
      return <strong key={key}>{piece.slice(2, -2)}</strong>;
    if (piece.startsWith("`") && piece.endsWith("`")) return <code key={key}>{piece.slice(1, -1)}</code>;
    if (/^\[\d+\]$/.test(piece)) {
      return (
        <sup key={key} className={styles.cite}>
          {piece.slice(1, -1)}
        </sup>
      );
    }
    return piece;
  });
}

/**
 * Minimal, safe rendering of the model's markdown: paragraphs, bullet/numbered lists, bold, code and [n]
 * citations. Everything is rendered as React text, never as HTML.
 */
export function RichText({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, b) => {
        const lines = block.split("\n");
        const key = `${b}-${block.slice(0, 20)}`;
        if (lines.every((l) => /^\s*([-*]|\d+\.)\s+/.test(l))) {
          const ordered = /^\s*\d+\./.test(lines[0] ?? "");
          const items = lines.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and only ever appended while streaming.
            <li key={`${i}-${l}`}>{inline(l.replace(/^\s*([-*]|\d+\.)\s+/, ""))}</li>
          ));
          return ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
        }
        return (
          <p key={key}>
            {lines.map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and only ever appended while streaming.
              <span key={`${i}-${l}`}>
                {i > 0 && <br />}
                {inline(l.replace(/^#+\s+/, ""))}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}
