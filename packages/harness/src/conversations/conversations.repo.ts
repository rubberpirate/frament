import { AppError, authorize, type Db, type RequestContext } from "@repo/core";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { conversation, message } from "./conversations.schema.ts";

export type StoredMessage = { id: string; role: "user" | "assistant"; parts: unknown[] };

/** Who a conversation belongs to: the visitor cookie or the signed-in user. Services own none. */
function ownerOf(ctx: RequestContext) {
  const p = ctx.principal;
  if (p.kind === "visitor") return { visitorId: p.visitorId, userId: null };
  if (p.kind === "user") return { visitorId: null, userId: p.userId };
  return null;
}

/** Org-scoped conversation store. Ownership is checked when a chat opens a conversation. */
export function conversationsRepo(db: Db, ctx: RequestContext) {
  const orgId = ctx.principal.orgId;
  const scoped = (id: string) => and(eq(conversation.id, id), eq(conversation.orgId, orgId));

  return {
    /**
     * Returns the caller's conversation, creating it on first use. Someone else's conversation, or one for a
     * different agent, is reported as NOT_FOUND so ids can't be probed.
     */
    async open(input: { id: string; agentId: string; agentVersionId: string | null; channel: string }) {
      const owner = ownerOf(ctx);
      if (!owner) throw new AppError("FORBIDDEN", "Only visitors and users can chat");
      await db
        .insert(conversation)
        .values({ ...input, orgId, ...owner })
        .onConflictDoNothing();
      const [row] = await db.select().from(conversation).where(scoped(input.id));
      const mine =
        row &&
        row.agentId === input.agentId &&
        row.visitorId === owner.visitorId &&
        row.userId === owner.userId;
      if (!mine) throw new AppError("NOT_FOUND", "Conversation not found");
      return row;
    },

    /** The caller's own conversation with this agent; anything else is NOT_FOUND. */
    async getOwned(id: string, agentId: string) {
      const owner = ownerOf(ctx);
      const [row] = await db.select().from(conversation).where(scoped(id));
      const mine =
        owner &&
        row &&
        row.agentId === agentId &&
        row.visitorId === owner.visitorId &&
        row.userId === owner.userId;
      if (!mine) throw new AppError("NOT_FOUND", "Conversation not found");
      return row;
    },

    async get(id: string) {
      const [row] = await db.select().from(conversation).where(scoped(id));
      if (!row) throw new AppError("NOT_FOUND", "Conversation not found");
      return row;
    },

    /** Admin inbox: newest conversations in the org. */
    async list(limit = 100) {
      authorize(ctx, "conversations:read");
      return db
        .select({
          id: conversation.id,
          agentId: conversation.agentId,
          channel: conversation.channel,
          intent: conversation.intent,
          summary: conversation.summary,
          nextAction: conversation.nextAction,
          updatedAt: conversation.updatedAt,
        })
        .from(conversation)
        .where(eq(conversation.orgId, orgId))
        .orderBy(desc(conversation.updatedAt))
        .limit(limit);
    },

    /** Admin transcript: any conversation in the org, not only the caller's own. */
    async getForAdmin(id: string) {
      authorize(ctx, "conversations:read");
      return this.get(id);
    },

    /** Idempotency point for chat requests: the same client message id can only start one turn. */
    async addUserMessage(conversationId: string, input: { uiId: string; parts: unknown[] }) {
      const [row] = await db
        .insert(message)
        .values({ orgId, conversationId, role: "user", ...input })
        .onConflictDoNothing()
        .returning({ id: message.id });
      if (!row) throw new AppError("CONFLICT", "This message was already sent");
      await db.update(conversation).set({ updatedAt: new Date() }).where(scoped(conversationId));
    },

    async addAssistantMessage(
      conversationId: string,
      input: { uiId: string; parts: unknown[]; runId: string },
    ) {
      await db
        .insert(message)
        .values({ orgId, conversationId, role: "assistant", ...input })
        .onConflictDoUpdate({ target: [message.conversationId, message.uiId], set: { parts: input.parts } });
    },

    async messages(conversationId: string): Promise<StoredMessage[]> {
      const rows = await db
        .select({ id: message.uiId, role: message.role, parts: message.parts })
        .from(message)
        .where(and(eq(message.conversationId, conversationId), eq(message.orgId, orgId)))
        .orderBy(asc(message.createdAt));
      return rows;
    },

    /** Shallow-merges into state in one statement, so concurrent tool writes to different keys don't clobber each other. */
    async patchState(conversationId: string, patch: Record<string, unknown>) {
      const [row] = await db
        .update(conversation)
        .set({ state: sql`${conversation.state} || ${JSON.stringify(patch)}::jsonb`, updatedAt: new Date() })
        .where(scoped(conversationId))
        .returning({ state: conversation.state });
      if (!row) throw new AppError("NOT_FOUND", "Conversation not found");
      return row.state;
    },

    async setSummary(
      conversationId: string,
      input: { intent: string | null; summary: string; nextAction: string },
    ) {
      await db.update(conversation).set(input).where(scoped(conversationId));
    },
  };
}
