"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Row = {
  id: string;
  channel: string;
  intent: string | null;
  summary: string | null;
  time: string;
};

const FILTERS = ["all", "public", "internal", "playground", "eval"] as const;

function label(value: string) {
  return value === "all" ? "All" : value[0]?.toUpperCase() + value.slice(1);
}

export function ConversationTable({ rows }: { rows: Row[] }) {
  const [channel, setChannel] = useState<(typeof FILTERS)[number]>("all");
  const visible = useMemo(
    () => (channel === "all" ? rows : rows.filter((row) => row.channel === channel)),
    [channel, rows],
  );

  return (
    <>
      <div className="pills tabs">
        {FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            aria-pressed={channel === filter}
            onClick={() => setChannel(filter)}
          >
            {label(filter)}
          </button>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th>Today (UTC)</th>
            <th>Channel</th>
            <th>Intent</th>
            <th>Summary</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/admin/conversations/${c.id}`}>{c.time}</Link>
              </td>
              <td>
                <span className="badge" data-plain="true">
                  {label(c.channel)}
                </span>
              </td>
              <td>{c.intent ? label(c.intent) : "—"}</td>
              <td>{c.summary ?? "No summary yet"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
