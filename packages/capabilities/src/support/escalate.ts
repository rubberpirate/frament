import { AppError, type Db, maskPii } from "@repo/core";
import { conversationsRepo, defineSkill, defineTool } from "@repo/harness";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { ESCALATION_CATEGORIES, escalation } from "./escalations.schema.ts";

export function supportTools(db: Db) {
  const escalate = defineTool({
    id: "support.escalate",
    version: 1,
    description:
      "Hand the conversation to a human. Use when you cannot resolve the request from the knowledge base, " +
      "for billing disputes, account changes, or when the visitor asks for a person.",
    input: z.object({
      category: z.enum(ESCALATION_CATEGORIES),
      reason: z.string().min(1).max(500).describe("What the human needs to know, without contact details"),
    }),
    sideEffect: "write",
    // Idempotent per conversation + category: retries and repeated calls reuse the open escalation.
    async execute({ category, reason }, tc) {
      if (!tc.conversationId) throw new AppError("VALIDATION_FAILED", "This tool needs a conversation");
      const orgId = tc.ctx.principal.orgId;
      const conversationId = tc.conversationId;
      await conversationsRepo(db, tc.ctx).get(conversationId);
      const [created] = await db
        .insert(escalation)
        .values({ orgId, conversationId, category, reason: String(maskPii(reason)) })
        .onConflictDoNothing()
        .returning({ id: escalation.id });
      const [row] = created
        ? [created]
        : await db
            .select({ id: escalation.id })
            .from(escalation)
            .where(
              and(
                eq(escalation.conversationId, conversationId),
                eq(escalation.category, category),
                eq(escalation.orgId, orgId),
              ),
            );
      if (!row) throw new Error("escalation lookup failed");
      await conversationsRepo(db, tc.ctx).patchState(conversationId, { escalationId: row.id });
      return { escalated: true, alreadyOpen: !created, note: "A person from the team will follow up." };
    },
  });
  return [escalate] as const;
}

export const escalationSkill = defineSkill({
  id: "support.escalation",
  version: 1,
  description: "Know when to hand over to a human.",
  instructions: `- If the knowledge base does not answer the question, say you don't know and offer to pass it to the team.
- Call support.escalate for billing disputes, refunds, account or contract changes, bugs you cannot solve, or when the
  visitor asks for a person. Tell them a human will follow up; don't promise timelines that aren't in the sources.`,
  tools: [{ id: "support.escalate", version: 1 }],
});
