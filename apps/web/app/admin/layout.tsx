import { can } from "@repo/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { getAdminSession } from "@/lib/session";
import { SignOutButton } from "./sign-out-button";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { user, orgName, principal } = await getAdminSession();
  return (
    <div className="admin">
      <header>
        <strong>{orgName}</strong>
        <nav>
          <Link href="/admin">Overview</Link>
          <Link href="/admin/agents">Agents</Link>
          {can({ principal, requestId: "nav" }, "agents:write") && <Link href="/admin/studio">Studio</Link>}
          <Link href="/admin/conversations">Conversations</Link>
          <Link href="/admin/leads">Leads</Link>
          <Link href="/admin/knowledge">Knowledge</Link>
          <Link href="/admin/evaluations">Evaluations</Link>
          <Link href="/admin/releases">Releases</Link>
          <Link href="/admin/settings">Settings</Link>
        </nav>
        <span>
          {user.email} · <em>{principal.role}</em>
        </span>
        <SignOutButton />
      </header>
      <main>{children}</main>
    </div>
  );
}
