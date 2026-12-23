import { langfuseTraceUrl } from "@repo/core";
import { conversationsRepo, runsRepo } from "@repo/harness";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function ConversationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  const { id } = await params;
  const conversations = conversationsRepo(server.db, ctx);
  const row = await conversations.getForAdmin(id);
  const messages = await conversations.messages(id);
  const runs = await runsRepo(server.db, ctx).listForConversation(id);
  return (
    <>
      <p className="kicker">Agent Foundation · Conversations</p>
      <h1>Conversation</h1>
      <p>Channel: {row.channel}</p>
      <p>Intent: {row.intent ?? "—"}</p>
      <p>Summary: {row.summary ?? "—"}</p>
      <p>Next action: {row.nextAction ?? "—"}</p>
      <h2>State</h2>
      <pre>{JSON.stringify(row.state, null, 2)}</pre>
      <h2>Transcript</h2>
      <ol>
        {messages.map((m) => (
          <li key={m.id}>
            <strong>{m.role}:</strong> {JSON.stringify(m.parts)}
          </li>
        ))}
      </ol>
      <h2>Runs</h2>
      <ul>
        {runs.map((r) => {
          const href = r.traceId ? langfuseTraceUrl(r.traceId, server.env.LANGFUSE_BASE_URL) : null;
          return (
            <li key={r.id}>
              {r.status} · {r.modelId} · {r.latencyMs ?? "—"} ms · {r.errorCode ?? "ok"}
              {href ? (
                <>
                  {" · "}
                  <a href={href} target="_blank" rel="noreferrer">
                    Langfuse trace
                  </a>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
