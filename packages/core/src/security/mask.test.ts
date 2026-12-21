import { expect, test } from "bun:test";
import { maskPii } from "./mask.ts";

test("masks emails and phone numbers deep inside values", () => {
  expect(
    maskPii({
      lead: { email: "jane.doe+x@acme.co.uk", phone: "+1 (555) 010-2030" },
      notes: ["call 555 010 2030 or mail jane@acme.com"],
      seats: 25,
      year: "2026",
    }),
  ).toEqual({
    lead: { email: "[email]", phone: "[phone]" },
    notes: ["call [phone] or mail [email]"],
    seats: 25,
    year: "2026",
  });
});

test("leaves null and non-PII strings alone", () => {
  expect(maskPii(null)).toBeNull();
  expect(maskPii("Pricing for 10 users")).toBe("Pricing for 10 users");
});
