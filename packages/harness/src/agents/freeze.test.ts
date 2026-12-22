import { describe, expect, test } from "bun:test";
import { isAppError } from "@repo/core";
import { z } from "zod";
import { createCatalog, defineSkill, defineTool } from "../catalog/catalog.ts";
import { freezeAgentConfig, hashJson } from "./freeze.ts";

const search = defineTool({
  id: "kb.search",
  version: 1,
  description: "search",
  input: z.object({ q: z.string() }),
  sideEffect: "none",
  execute: async () => [],
});
const grounded = defineSkill({
  id: "kb.grounded",
  version: 1,
  description: "",
  instructions: "cite",
  tools: [{ id: "kb.search", version: 1 }],
});
const deps = {
  catalog: createCatalog({ tools: [search], skills: [grounded] }),
  resolveModelId: (id: string) => (id === "chat-default" ? "tokenrouter:some/model" : id),
  readyVersionIds: async (slugs: string[]) => (slugs.includes("kb") ? ["v2", "v1"] : []),
};
const draft = {
  schemaVersion: 1,
  name: "Support",
  audience: "public",
  instructions: "Help.",
  knowledge: { collectionIds: ["kb"] },
  skills: [{ id: "kb.grounded", version: 1 }],
};

describe("freezeAgentConfig", () => {
  test("pins the concrete model, expanded tools and exact knowledge versions", async () => {
    const frozen = await freezeAgentConfig(draft, deps);
    expect(frozen.resolved).toEqual({
      modelId: "tokenrouter:some/model",
      tools: ["kb.search@1"],
      skills: ["kb.grounded@1"],
      knowledgeVersionIds: ["v1", "v2"],
    });
    expect(frozen.configHash).toMatch(/^[0-9a-f]{64}$/);
  });

  test("same content gives the same hash; any change gives a new one", async () => {
    const a = await freezeAgentConfig(draft, deps);
    const b = await freezeAgentConfig({ ...draft }, deps);
    const c = await freezeAgentConfig({ ...draft, instructions: "Help more." }, deps);
    expect(a.configHash).toBe(b.configHash);
    expect(c.configHash).not.toBe(a.configHash);
  });

  test("rejects capabilities that are not in the catalog", async () => {
    const bad = { ...draft, tools: [{ id: "shell.exec", version: 1 }] };
    const error = await freezeAgentConfig(bad, deps).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("VALIDATION_FAILED");
  });

  test("hashJson ignores key order", () => {
    expect(hashJson({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(hashJson({ b: [1, { d: 3, c: 2 }], a: 1 }));
  });
});
