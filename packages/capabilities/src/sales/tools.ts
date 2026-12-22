import { AppError, type Db } from "@repo/core";
import { conversationsRepo, defineSkill, defineTool, type ToolContext } from "@repo/harness";
import { z } from "zod";
import { leadsRepo, Qualification } from "./leads.ts";
import { CONSENT_TEXT, CONSENT_TEXT_VERSION, SalesState } from "./state.ts";

async function loadState(db: Db, tc: ToolContext) {
  if (!tc.conversationId) throw new AppError("VALIDATION_FAILED", "This tool needs a conversation");
  const conversation = await conversationsRepo(db, tc.ctx).get(tc.conversationId);
  return { conversationId: conversation.id, state: SalesState.parse(conversation.state) };
}

const nullableText = (description: string) => z.string().nullable().optional().describe(description);
const nullableList = (description: string) => z.array(z.string()).nullable().optional().describe(description);

/** Plain input schema for the model; `Qualification` then normalises it (trims, empty → null). */
const SaveLeadInput = z.object({
  industry: nullableText("Visitor's industry, only if they stated it; otherwise null"),
  productInterest: nullableList("Products they asked about or want, otherwise null"),
  businessProblem: nullableText("The problem they want to solve, in their words; otherwise null"),
  existingSystems: nullableList("Tools/vendors they use today, only if mentioned; otherwise null"),
  timeline: nullableText("When they want to start, only if stated; otherwise null"),
  commercialIntent: z
    .enum(["low", "medium", "high"])
    .nullable()
    .optional()
    .describe("Your read of buying intent"),
});

export function salesTools(db: Db) {
  const requestContactConsent = defineTool({
    id: "sales.request_contact_consent",
    version: 1,
    description:
      "Show the visitor a consent card with a contact form. Use only when they want a follow-up (demo, quote, call). " +
      "Never ask them to type contact details into the chat.",
    input: z.object({
      reason: z.string().min(1).max(200).describe("Why a follow-up helps them, shown on the card"),
    }),
    sideEffect: "none",
    async execute({ reason }, tc) {
      const { state } = await loadState(db, tc);
      if (state.consent?.granted && state.contact) return { status: "already_granted" as const };
      return {
        status: "form_shown" as const,
        reason,
        consentText: CONSENT_TEXT,
        textVersion: CONSENT_TEXT_VERSION,
      };
    },
  });

  const saveLead = defineTool({
    id: "sales.save_lead",
    version: 1,
    description:
      "Save the visitor as a sales lead after they granted consent through the form. Contact details are taken from " +
      "the form automatically. Fill qualification fields only with what the visitor said; leave the rest null.",
    input: SaveLeadInput,
    sideEffect: "write",
    async execute(input, tc) {
      const { conversationId, state } = await loadState(db, tc);
      // Consent and contact come from the visitor's own form submission, never from the model.
      if (!state.consent?.granted || !state.contact) {
        throw new AppError(
          "FORBIDDEN",
          "The visitor has not consented to be contacted. Offer follow-up with sales.request_contact_consent.",
        );
      }
      const { leadId, created } = await leadsRepo(db, tc.ctx).upsert({
        contact: state.contact,
        qualification: Qualification.parse(input),
        consent: state.consent,
        sourceConversationId: conversationId,
        sandboxKey: tc.channel === "eval" || tc.channel === "playground" ? conversationId : "",
      });
      await conversationsRepo(db, tc.ctx).patchState(conversationId, { leadId });
      return { saved: true, updatedExisting: !created };
    },
  });

  return [requestContactConsent, saveLead] as const;
}

/** Frozen: published versions reference v1, so its text must never change. New configs use v2. */
export const qualificationSkillV1 = defineSkill({
  id: "sales.qualification",
  version: 1,
  description: "Support first; qualify gently and capture leads only with consent.",
  instructions: `- Always answer the visitor's actual question first. Support never depends on sharing contact details.
- When the visitor shows buying interest (demo, pricing for their team, trial, talking to sales), ask at most ONE short,
  contextual question per turn to understand their industry, the problem they want to solve, the systems they use today
  and their timeline. Do not interrogate, and do not ask questions they already answered.
- Offer a follow-up only when they ask for one or clearly want it. Then call sales.request_contact_consent; the visitor
  fills in a form. Never ask them to type an email or phone number in the chat.
- When the conversation state shows contactConsent "granted", call sales.save_lead once, with only facts the visitor
  stated. Unknown fields stay null; never guess them.
- If they decline, respect it, keep helping, and do not ask again.`,
  tools: [
    { id: "sales.request_contact_consent", version: 1 },
    { id: "sales.save_lead", version: 1 },
  ],
});

/** v2: saving a consented lead comes before any further qualification (eval: unknown-fields-stay-null). */
export const qualificationSkill = defineSkill({
  id: "sales.qualification",
  version: 2,
  description: "Support first; qualify gently and capture leads only with consent.",
  instructions: `- FIRST check the conversation state. If contactConsent is "granted" and leadSaved is false, call
  sales.save_lead in this turn before asking anything else, with only facts the visitor stated (unknown fields null,
  never guessed). Then briefly confirm that the team will follow up. Do not ask more qualification questions first.
- Always answer the visitor's actual question. Support never depends on sharing contact details.
- When the visitor shows buying interest (demo, pricing for their team, trial, talking to sales), ask at most ONE short,
  contextual question per turn about their industry, the problem they want to solve, the systems they use today or
  their timeline. Do not interrogate, and do not ask questions they already answered.
- When they ask for a follow-up (demo, call, "have someone contact me"), call sales.request_contact_consent; the
  visitor fills in a form. Never ask them to type an email or phone number in the chat.
- If contactConsent is "declined", respect it, keep helping, and do not ask again.`,
  tools: [
    { id: "sales.request_contact_consent", version: 1 },
    { id: "sales.save_lead", version: 1 },
  ],
});
