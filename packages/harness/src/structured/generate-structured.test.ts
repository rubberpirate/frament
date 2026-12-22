import { describe, expect, test } from "bun:test";
import { isAppError } from "@repo/core";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { generateStructured } from "./generate-structured.ts";

const reply = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage: {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  },
  warnings: [],
});

/** A model that returns the scripted replies in order and records the prompts it received. */
function scripted(...texts: string[]) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      prompts.push(JSON.stringify(options.prompt));
      return reply(texts[prompts.length - 1] ?? "");
    },
  });
  return { model, prompts };
}

const schema = z.object({ intent: z.enum(["support", "sales"]) });
const input = { schema, system: "Classify.", prompt: "Can I get a demo?" };

describe("generateStructured", () => {
  test("returns valid output on the first try", async () => {
    const { model, prompts } = scripted('{"intent":"sales"}');
    expect(await generateStructured({ ...input, model })).toEqual({ intent: "sales" });
    expect(prompts).toHaveLength(1);
  });

  test("repairs once, telling the model what was wrong", async () => {
    const { model, prompts } = scripted('{"intent":"buying"}', '{"intent":"sales"}');
    expect(await generateStructured({ ...input, model })).toEqual({ intent: "sales" });
    expect(prompts[1]).toContain("previous reply was rejected");
  });

  test("gives up with INVALID_MODEL_OUTPUT after the repair fails", async () => {
    const { model } = scripted("not json", "still not json");
    const error = await generateStructured({ ...input, model }).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("INVALID_MODEL_OUTPUT");
  });
});
