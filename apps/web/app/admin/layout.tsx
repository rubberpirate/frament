import { can } from "@repo/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { getAdminSession } from "@/lib/session";
import { AdminNav } from "./nav";
import { SignOutButton } from "./sign-out-button";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { user, orgName, principal } = await getAdminSession();
  return (
    <div className="admin">
      <aside>
        <Link href="/" className="brand">
          Agent Foundation
        </Link>
        <p className="org">{orgName}</p>
        <AdminNav canStudio={can({ principal, requestId: "nav" }, "agents:write")} />
        <div className="account">
          <span>
            {user.email}, {principal.role}
          </span>
          <SignOutButton />
        </div>
      </aside>
      <main>{children}</main>
    </div>
  );
}
