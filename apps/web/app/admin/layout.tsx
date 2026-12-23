import { leadsRepo } from "@repo/capabilities";
import { can } from "@repo/core";
import { agentsRepo, conversationsRepo } from "@repo/harness";
import Link from "next/link";
import type { ReactNode } from "react";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { AdminNav } from "./nav";
import { SignOutButton } from "./sign-out-button";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { user, orgName, principal } = await getAdminSession();
  const ctx = { principal, requestId: "nav" };
  const agents = await agentsRepo(server.db, ctx).list();
  const conversations = can(ctx, "conversations:read")
    ? (await conversationsRepo(server.db, ctx).list(1000)).length
    : 0;
  const leads = can(ctx, "leads:read") ? (await leadsRepo(server.db, ctx).list()).length : 0;
  return (
    <div className="admin">
      <aside>
        <Link href="/" className="brand">
          <span className="mark" aria-hidden="true">
            ✳
          </span>
          Agent Foundation
        </Link>
        <p className="org">{orgName} workspace</p>
        <AdminNav
          canStudio={can(ctx, "agents:write")}
          counts={{ agents: agents.length, conversations, leads }}
        />
        <div className="account">
          <span>
            {user.email}, {principal.role}
          </span>
          <SignOutButton />
        </div>
      </aside>
      <main>
        <div className="adminPanel">{children}</div>
      </main>
    </div>
  );
}
