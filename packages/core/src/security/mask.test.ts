import { expect, test } from "bun:test";
import { maskPii, maskSpanAttributes } from "./mask.ts";

test("masks emails, phones, IPs and lead fields deep inside values", () => {
  expect(
    maskPii({
      lead: { email: "jane.doe+x@acme.co.uk", phone: "+1 (555) 010-2030", name: "Jane Doe" },
      notes: ["call 555 010 2030 or mail jane@acme.com from 203.0.113.10"],
      seats: 25,
      year: "2026",
    }),
  ).toEqual({
    lead: { email: "[REDACTED:email]", phone: "[REDACTED:phone]", name: "[REDACTED:name]" },
    notes: ["call [REDACTED:phone] or mail [REDACTED:email] from [REDACTED:ip]"],
    seats: 25,
    year: "2026",
  });
});

test("leaves null and non-PII strings alone", () => {
  expect(maskPii(null)).toBeNull();
  expect(maskPii("Pricing for 10 users")).toBe("Pricing for 10 users");
});

test("masks emails inside AI SDK gen_ai span attributes", () => {
  const attributes: Record<string, unknown> = {
    "gen_ai.input.messages": '[{"role":"user","content":"mail me at phase8@example.test"}]',
    "gen_ai.request.model": "openai/gpt-oss-120b",
    tags: ["keep", "write to ops@example.test"],
    tokens: 12,
  };
  maskSpanAttributes(attributes);
  expect(attributes).toEqual({
    "gen_ai.input.messages": '[{"role":"user","content":"mail me at [REDACTED:email]"}]',
    "gen_ai.request.model": "openai/gpt-oss-120b",
    tags: ["keep", "write to [REDACTED:email]"],
    tokens: 12,
  });
});
