import { z } from "zod";
import { ContactForm } from "./leads.ts";

export const CONSENT_TEXT_VERSION = "2026-12-v1";
export const CONSENT_TEXT =
  "I agree that my contact details are stored and that the team may contact me about this request.";

const ConsentRecord = z.object({ granted: z.boolean(), at: z.string(), textVersion: z.string() });

/** The sales/support part of conversation state. Other capabilities may add keys, so unknown keys pass through. */
export const SalesState = z
  .object({
    consent: ConsentRecord.nullish(),
    contact: ContactForm.nullish(),
    leadId: z.string().nullish(),
    escalationId: z.string().nullish(),
  })
  .loose();
export type SalesState = z.infer<typeof SalesState>;

export type ConsentDecision = { granted: true; contact: ContactForm } | { granted: false };

/** State patch for the visitor's click on the consent card. This is the only way consent is ever granted. */
export function consentPatch(decision: ConsentDecision, now = new Date()): Partial<SalesState> {
  const consent = { granted: decision.granted, at: now.toISOString(), textVersion: CONSENT_TEXT_VERSION };
  return decision.granted ? { consent, contact: decision.contact } : { consent, contact: null };
}

/** What the model sees of the state: facts it needs to behave, without the contact details themselves. */
export function stateForPrompt(raw: unknown): Record<string, unknown> {
  const state = SalesState.safeParse(raw ?? {});
  if (!state.success) return {};
  const { consent, contact, leadId, escalationId } = state.data;
  return {
    contactConsent: consent ? (consent.granted ? "granted" : "declined") : "not_asked",
    contactDetailsOnFile: Boolean(contact),
    leadSaved: Boolean(leadId),
    escalated: Boolean(escalationId),
  };
}
