"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS = [
  { label: null, links: [{ href: "/admin", label: "Overview" }] },
  {
    label: "Build",
    links: [
      { href: "/admin/agents", label: "Agents" },
      { href: "/admin/studio", label: "Studio", studio: true },
      { href: "/admin/knowledge", label: "Knowledge" },
    ],
  },
  {
    label: "Operate",
    links: [
      { href: "/admin/conversations", label: "Conversations" },
      { href: "/admin/leads", label: "Leads" },
    ],
  },
  {
    label: "Ship",
    links: [
      { href: "/admin/evaluations", label: "Evaluations" },
      { href: "/admin/releases", label: "Releases" },
      { href: "/admin/settings", label: "Settings" },
    ],
  },
] as const;

export function AdminNav({ canStudio }: { canStudio: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin">
      {GROUPS.map((group) => {
        const links = group.links.filter((link) => !("studio" in link) || canStudio);
        if (links.length === 0) return null;
        return (
          <div key={group.label ?? "home"} className="navGroup">
            {group.label && <p className="navLabel">{group.label}</p>}
            {links.map((link) => {
              const current = link.href === "/admin" ? path === "/admin" : path.startsWith(link.href);
              return (
                <Link key={link.href} href={link.href} aria-current={current ? "page" : undefined}>
                  {link.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
