import { conversationsRepo } from "@repo/harness";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { ConversationTable } from "./filters";

export default async function ConversationsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const rows = await conversationsRepo(server.db, ctx).list();
  return (
    <>
      <h1>Conversations</h1>
      <p className="lede">Recent activity across every channel.</p>
      <ConversationTable
        rows={rows.map((c) => ({
          id: c.id,
          channel: c.channel,
          intent: c.intent,
          summary: c.summary,
          time: c.updatedAt.toISOString().slice(11, 16),
        }))}
      />
    </>
  );
}
