"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/agents", label: "Agents" },
  { href: "/admin/studio", label: "Studio", studio: true },
  { href: "/admin/conversations", label: "Conversations" },
  { href: "/admin/leads", label: "Leads" },
  { href: "/admin/knowledge", label: "Knowledge" },
  { href: "/admin/evaluations", label: "Evaluations" },
  { href: "/admin/releases", label: "Releases" },
  { href: "/admin/settings", label: "Settings" },
] as const;

export function AdminNav({ canStudio }: { canStudio: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin">
      {LINKS.filter((link) => !("studio" in link) || canStudio).map((link) => {
        const current = link.href === "/admin" ? path === "/admin" : path.startsWith(link.href);
        return (
          <Link key={link.href} href={link.href} aria-current={current ? "page" : undefined}>
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
