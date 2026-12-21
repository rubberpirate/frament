import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createCatalog, defineSkill, defineTool, toolName } from "./catalog.ts";

const search = defineTool({
  id: "knowledge.search",
  version: 1,
  description: "Search docs",
  input: z.object({ query: z.string() }),
  sideEffect: "none",
  execute: async () => [],
});
const escalate = defineTool({
  id: "support.escalate",
  version: 1,
  description: "Escalate",
  input: z.object({ reason: z.string() }),
  sideEffect: "write",
  execute: async () => ({ ok: true }),
});
const grounded = defineSkill({
  id: "knowledge.grounded_answering",
  version: 1,
  description: "Answer with citations",
  instructions: "Cite sources.",
  tools: [{ id: "knowledge.search", version: 1 }],
});

const catalog = createCatalog({ tools: [search, escalate], skills: [grounded] });

describe("catalog.resolve", () => {
  test("expands skills into their tools and de-duplicates", () => {
    const resolved = catalog.resolve({
      tools: [
        { id: "knowledge.search", version: 1 },
        { id: "support.escalate", version: 1 },
      ],
      skills: [{ id: "knowledge.grounded_answering", version: 1 }],
    });
    expect(resolved.tools.map((t) => t.id)).toEqual(["knowledge.search", "support.escalate"]);
    expect(resolved.skills.map((s) => s.id)).toEqual(["knowledge.grounded_answering"]);
  });

  test("rejects tools and skills that are not in the catalog, or the wrong version", () => {
    try {
      catalog.resolve({
        tools: [
          { id: "shell.exec", version: 1 },
          { id: "support.escalate", version: 2 },
        ],
        skills: [{ id: "made.up", version: 1 }],
      });
      throw new Error("expected to throw");
    } catch (error) {
      expect(error).toMatchObject({ code: "VALIDATION_FAILED" });
      const messages = (error as { details: { message: string }[] }).details.map((d) => d.message);
      expect(messages).toEqual(["skill made.up@1", "tool shell.exec@1", "tool support.escalate@2"]);
    }
  });
});

test("toolName makes ids safe for provider tool-name rules", () => {
  expect(toolName("sales.save_lead")).toBe("sales_save_lead");
});
