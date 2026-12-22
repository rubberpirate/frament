import { describe, expect, test } from "bun:test";
import { ContactForm, mergeLead, Qualification } from "./leads.ts";

const unknown = Qualification.parse({});

describe("lead validation", () => {
  test("unknown qualification fields stay null", () => {
    expect(unknown).toEqual({
      industry: null,
      productInterest: null,
      businessProblem: null,
      existingSystems: null,
      timeline: null,
      commercialIntent: null,
    });
    expect(Qualification.parse({ industry: "  ", productInterest: [] }).industry).toBeNull();
  });

  test("contact form rejects invalid email and normalises case", () => {
    expect(ContactForm.safeParse({ name: "Ana", email: "not-an-email" }).success).toBe(false);
    expect(ContactForm.parse({ name: "Ana", email: "Ana@Acme.COM" })).toEqual({
      name: "Ana",
      email: "ana@acme.com",
      company: null,
      designation: null,
    });
  });
});

describe("mergeLead", () => {
  const base = { name: "Ana", company: null, designation: null, ...unknown, industry: "fintech" };

  test("new values fill unknown fields; nulls never erase known ones", () => {
    const { merged, changes } = mergeLead(base, { ...base, company: "Acme", industry: null });
    expect(merged.company).toBe("Acme");
    expect(merged.industry).toBe("fintech");
    expect(changes).toEqual([]);
  });

  test("conflicting values take the latest and record the old one", () => {
    const { merged, changes } = mergeLead(base, { ...base, industry: "healthcare" });
    expect(merged.industry).toBe("healthcare");
    expect(changes).toEqual([{ field: "industry", from: "fintech", to: "healthcare" }]);
  });
});
