import { CONSENT_TEXT } from "@repo/capabilities";
import { type RequestContext, resolvePrincipal } from "@repo/core";
import { agentsRepo, findAgentBySlugs } from "@repo/harness";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { server } from "@/lib/server";
import { Chat } from "./chat";

type Props = { params: Promise<{ org: string; agent: string }> };

/** Customer chat for any published agent. Internal agents use the same page but require a signed-in org member. */
export default async function ChatPage({ params }: Props) {
  const { org, agent: slug } = await params;
  const target = await findAgentBySlugs(server.db, org, slug);
  if (!target) notFound();

  if (target.audience === "internal") {
    const principal = await resolvePrincipal(server.auth, server.db, await headers());
    if (!principal) redirect("/sign-in");
    if (principal.orgId !== target.orgId) notFound();
  }

  // Reads only the published version's display name.
  const ctx: RequestContext = {
    principal: { kind: "service", apiKeyId: "web:chat-page", orgId: target.orgId, scopes: [] },
    requestId: crypto.randomUUID(),
  };
  const active = await agentsRepo(server.db, ctx)
    .getActive(target.agentId)
    .catch(() => null);
  if (!active) notFound();

  return <Chat org={org} agent={slug} name={active.agent.name} consentText={CONSENT_TEXT} />;
}
