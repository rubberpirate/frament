import { AppError } from "@repo/core";
import { generateText, type LanguageModel, NoObjectGeneratedError, Output } from "ai";
import type { z } from "zod";

export type StructuredInput<T> = {
  model: LanguageModel;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
};

/**
 * Structured output with one repair attempt: if the model's JSON doesn't match the schema, it is asked once
 * more with the validation error. A second failure is a typed INVALID_MODEL_OUTPUT so callers can fall back.
 */
export async function generateStructured<T>(input: StructuredInput<T>): Promise<T> {
  let prompt = input.prompt;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await generateText({
        model: input.model,
        output: Output.object({ schema: input.schema }),
        system: input.system,
        prompt,
        abortSignal: input.abortSignal,
        telemetry: { functionId: "generate-structured" },
      });
      return result.output;
    } catch (error) {
      if (!NoObjectGeneratedError.isInstance(error)) throw error;
      const reason = error.cause instanceof Error ? error.cause.message.slice(0, 500) : "not valid JSON";
      prompt = `${input.prompt}\n\nYour previous reply was rejected: ${reason}\nReply again with only JSON that matches the schema.`;
    }
  }
  throw new AppError("INVALID_MODEL_OUTPUT", "The model did not return valid structured output");
}
