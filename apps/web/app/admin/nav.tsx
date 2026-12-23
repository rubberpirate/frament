"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type Counts = { agents: number; conversations: number; leads: number };

const GROUPS = [
  {
    label: null,
    links: [{ href: "/admin", label: "Overview", icon: "overview" }],
  },
  {
    label: "Build",
    links: [
      { href: "/admin/agents", label: "Agents", icon: "agents", count: "agents" },
      { href: "/admin/studio", label: "Studio", icon: "studio", studio: true },
      { href: "/admin/knowledge", label: "Knowledge", icon: "knowledge" },
    ],
  },
  {
    label: "Operate",
    links: [
      { href: "/admin/conversations", label: "Conversations", icon: "conversations", count: "conversations" },
      { href: "/admin/leads", label: "Leads", icon: "leads", count: "leads" },
    ],
  },
  {
    label: "Ship",
    links: [
      { href: "/admin/evaluations", label: "Evaluations", icon: "evaluations" },
      { href: "/admin/releases", label: "Releases", icon: "releases" },
      { href: "/admin/settings", label: "Settings", icon: "settings" },
    ],
  },
] as const;

function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    overview: <path d="M3 3h4v4H3zm6 0h4v4H9zM3 9h4v4H3zm6 0h4v4H9z" />,
    agents: <path d="M3 4h10v2H3zm0 4h10v2H3zm0 4h7v2H3z" />,
    studio: <path d="M3 12.5 11.5 4l1.5 1.5L4.5 14H3z" />,
    knowledge: <path d="M3 3h8l2 2v8H3zm2 3h6v1.2H5zm0 2.4h6v1.2H5z" />,
    conversations: <path d="M3 3h10v7H7l-3 2.5V10H3z" />,
    leads: <path d="M8 8a2.2 2.2 0 1 0 0-4.4A2.2 2.2 0 0 0 8 8zm-4 5c0-2.2 1.8-3.5 4-3.5s4 1.3 4 3.5" />,
    evaluations: <path d="M8 2.5 13.5 8 8 13.5 2.5 8zm0 2.2L4.7 8 8 11.3 11.3 8z" />,
    releases: <path d="M8 2.5v7.2M5.2 6.8 8 9.6l2.8-2.8M3.5 12.5h9" />,
    settings: (
      <path d="M8 5.6A2.4 2.4 0 1 0 8 10.4 2.4 2.4 0 0 0 8 5.6zM3 8h1.4M11.6 8H13M8 3v1.4M8 11.6V13" />
    ),
  };
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
      {paths[name]}
    </svg>
  );
}

export function AdminNav({ canStudio, counts }: { canStudio: boolean; counts: Counts }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin">
      {GROUPS.map((group) => (
        <div key={group.label ?? "root"} className="navGroup">
          {group.label ? <p className="navLabel">{group.label}</p> : null}
          {group.links
            .filter((link) => !("studio" in link) || canStudio)
            .map((link) => {
              const current = link.href === "/admin" ? path === "/admin" : path.startsWith(link.href);
              const count = "count" in link ? counts[link.count] : null;
              return (
                <Link key={link.href} href={link.href} aria-current={current ? "page" : undefined}>
                  <Icon name={link.icon} />
                  {link.label}
                  {count !== null ? <span className="count">{count}</span> : null}
                </Link>
              );
            })}
        </div>
      ))}
    </nav>
  );
}
