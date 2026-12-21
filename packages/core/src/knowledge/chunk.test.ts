import { describe, expect, test } from "bun:test";
import { chunkMarkdown } from "./chunk.ts";

describe("chunkMarkdown", () => {
  test("tracks the heading path and resets deeper levels", () => {
    const chunks = chunkMarkdown(
      [
        "# Pricing",
        "Intro.",
        "## Team plan",
        "Up to 50 engineers.",
        "## Enterprise",
        "Custom.",
        "# FAQ",
        "Q?",
      ].join("\n\n"),
    );
    expect(chunks.map((c) => [c.headingPath, c.content])).toEqual([
      ["Pricing", "Intro."],
      ["Pricing > Team plan", "Up to 50 engineers."],
      ["Pricing > Enterprise", "Custom."],
      ["FAQ", "Q?"],
    ]);
    expect(chunks.map((c) => c.ordinal)).toEqual([0, 1, 2, 3]);
  });

  test("recognises headings directly followed by text without a blank line", () => {
    const chunks = chunkMarkdown(
      "# Security\n## Certifications\nSOC 2 Type II.\nRenewed yearly.\n## Residency\nEU.",
    );
    expect(chunks.map((c) => [c.headingPath, c.content])).toEqual([
      ["Security > Certifications", "SOC 2 Type II.\nRenewed yearly."],
      ["Security > Residency", "EU."],
    ]);
  });

  test("packs paragraphs up to the size limit and overlaps by one paragraph", () => {
    const para = (n: number) => `${n} ${"word ".repeat(120)}`.trim();
    const chunks = chunkMarkdown(["# Doc", para(1), para(2), para(3), para(4)].join("\n\n"));
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(1500);
    const second = chunks[1]?.content ?? "";
    expect(chunks[0]?.content.endsWith(second.split("\n\n")[0] ?? "x")).toBe(true);
  });

  test("splits a single huge paragraph on sentences", () => {
    const chunks = chunkMarkdown(`${"This is a sentence. ".repeat(300)}`);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(1500);
    expect(chunks[0]?.headingPath).toBe("");
  });
});
