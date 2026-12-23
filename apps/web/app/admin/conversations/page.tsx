import { conversationsRepo } from "@repo/harness";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";
import { PageHead } from "../page-head";
import { ConversationTable } from "./filters";

export default async function ConversationsPage() {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const rows = await conversationsRepo(server.db, ctx).list();
  return (
    <>
      <PageHead title="Conversations" lede="Recent activity across every channel." />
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
