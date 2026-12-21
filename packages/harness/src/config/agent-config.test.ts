import { describe, expect, test } from "bun:test";
import { parseAgentConfig } from "./agent-config.ts";

const minimal = {
  schemaVersion: 1,
  name: "Support",
  audience: "public",
  instructions: "Help visitors with product questions.",
};

describe("parseAgentConfig", () => {
  test("fills safe defaults for everything optional", () => {
    const config = parseAgentConfig(minimal);
    expect(config.model).toEqual({ id: "chat-default", temperature: 0.3, maxOutputTokens: 1200 });
    expect(config.policies.maxSteps).toBe(5);
    expect(config.knowledge.requireCitations).toBe(true);
    expect(config.tools).toEqual([]);
    expect(config.evaluation.datasetId).toBeNull();
  });

  test("rejects limits outside the allowed range, listing each path", () => {
    try {
      parseAgentConfig({ ...minimal, policies: { maxSteps: 50 }, model: { temperature: 3 } });
      throw new Error("expected to throw");
    } catch (error) {
      expect(error).toMatchObject({ code: "VALIDATION_FAILED" });
      const paths = (error as { details: { path: string }[] }).details.map((d) => d.path);
      expect(paths).toEqual(expect.arrayContaining(["policies.maxSteps", "model.temperature"]));
    }
  });

  test("rejects unknown schema versions and missing instructions", () => {
    expect(() => parseAgentConfig({ ...minimal, schemaVersion: 2 })).toThrow();
    expect(() => parseAgentConfig({ ...minimal, instructions: "" })).toThrow();
  });
});
