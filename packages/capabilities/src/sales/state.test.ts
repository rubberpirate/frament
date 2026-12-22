import { describe, expect, test } from "bun:test";
import { consentPatch, stateForPrompt } from "./state.ts";

describe("stateForPrompt", () => {
  test("tells the model consent was given without exposing the contact details", () => {
    const contact = { name: "Ana", email: "ana@acme.com", company: null, designation: null };
    const view = stateForPrompt({ ...consentPatch({ granted: true, contact }), leadId: "l1" });
    expect(view).toEqual({
      contactConsent: "granted",
      contactDetailsOnFile: true,
      leadSaved: true,
      escalated: false,
    });
    expect(JSON.stringify(view)).not.toContain("ana@acme.com");
  });

  test("empty or malformed state reads as not asked", () => {
    expect(stateForPrompt(null)).toMatchObject({ contactConsent: "not_asked" });
    expect(stateForPrompt({ consent: "yes" })).toEqual({});
  });
});
