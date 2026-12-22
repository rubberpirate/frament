import type { Db, RequestContext } from "@repo/core";
import { conversationsRepo } from "@repo/harness";
import { z } from "zod";
import { ContactForm } from "./leads.ts";
import { consentPatch } from "./state.ts";

export const ConsentRequest = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("granted"), contact: ContactForm }),
  z.object({ decision: z.literal("declined") }),
]);
export type ConsentRequest = z.infer<typeof ConsentRequest>;

/**
 * Records the visitor's own click on the consent card. This HTTP action, not the model, is the only way consent
 * and contact details enter a conversation; only the conversation's owner can do it.
 */
export async function recordConsent(
  db: Db,
  ctx: RequestContext,
  input: { agentId: string; conversationId: string; request: ConsentRequest },
) {
  const conversations = conversationsRepo(db, ctx);
  await conversations.getOwned(input.conversationId, input.agentId);
  const { request } = input;
  await conversations.patchState(
    input.conversationId,
    consentPatch(
      request.decision === "granted" ? { granted: true, contact: request.contact } : { granted: false },
    ),
  );
}
