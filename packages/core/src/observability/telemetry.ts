import { LangfuseClient } from "@langfuse/client";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { getActiveTraceId, propagateAttributes } from "@langfuse/tracing";
import { LangfuseVercelAiSdkIntegration } from "@langfuse/vercel-ai-sdk";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { registerTelemetry } from "ai";
import type { Env } from "../config/env.ts";
import { maskPii, maskSpanAttributes } from "../security/mask.ts";
import { logger } from "./logger.ts";

export type TraceAttrs = {
  userId?: string;
  sessionId?: string;
  traceName?: string;
  metadata?: Record<string, string>;
};

type TelemetryState = {
  started: boolean;
  processor?: LangfuseSpanProcessor;
  sdk?: NodeSDK;
  client?: LangfuseClient;
  baseUrl?: string;
};

const globalState = globalThis as unknown as { __telemetry?: TelemetryState };
if (!globalState.__telemetry) globalState.__telemetry = { started: false };
const state: TelemetryState = globalState.__telemetry;

/** Starts OTel export to Langfuse once per process. Missing keys leave tracing as a no-op. */
export async function startTelemetry(env: Env): Promise<void> {
  if (state.started) return;
  state.started = true;
  state.baseUrl = env.LANGFUSE_BASE_URL;
  if (!env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY) {
    logger.info("Langfuse keys not set; tracing export disabled");
    return;
  }

  const processor = new LangfuseSpanProcessor({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
    environment: env.NODE_ENV,
    mask: ({ data }) => maskPii(data),
  });
  // Langfuse masks langfuse.* only. AI SDK 7 puts the prompt on gen_ai.input.messages.
  const sdk = new NodeSDK({
    spanProcessors: [
      {
        onStart: (span, parentContext) => processor.onStart(span, parentContext),
        onEnd: (span) => {
          maskSpanAttributes(span.attributes as Record<string, unknown>);
          processor.onEnd(span);
        },
        forceFlush: () => processor.forceFlush(),
        shutdown: () => processor.shutdown(),
      },
    ],
  });
  sdk.start();
  registerTelemetry(new LangfuseVercelAiSdkIntegration());
  state.processor = processor;
  state.sdk = sdk;
  state.client = new LangfuseClient({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
  });
}

/** Groups child spans under one Langfuse trace. No-ops when telemetry was never started. */
export function withTraceContext<T>(attrs: TraceAttrs, fn: () => T): T {
  if (!state.processor) return fn();
  return propagateAttributes(
    {
      userId: attrs.userId,
      sessionId: attrs.sessionId,
      traceName: attrs.traceName,
      metadata: attrs.metadata,
    },
    fn,
  );
}

export function currentTraceId(): string | undefined {
  return getActiveTraceId();
}

export function langfuseTraceUrl(traceId: string, baseUrl = state.baseUrl): string | null {
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/$/, "")}/trace/${traceId}`;
}

export function recordEvalScore(input: {
  name: string;
  value: number;
  comment?: string;
  traceId?: string;
}): void {
  state.client?.score.create(input);
}

/** Stores the frozen agent instructions as a Langfuse prompt version. Failures stay in logs. */
export async function recordPromptVersion(input: {
  name: string;
  prompt: string;
  labels?: string[];
}): Promise<void> {
  if (!state.client) return;
  try {
    await state.client.prompt.create({
      name: input.name,
      type: "text",
      prompt: input.prompt,
      labels: input.labels,
    });
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : "prompt create failed" },
      "langfuse prompt version failed",
    );
  }
}

/** Sends queued spans and scores. Failures stay in logs so a Langfuse outage cannot break a request. */
export async function flushTelemetry(): Promise<void> {
  try {
    await state.processor?.forceFlush();
    await state.client?.flush();
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : "flush failed" }, "telemetry flush failed");
  }
}

export async function shutdownTelemetry(): Promise<void> {
  await flushTelemetry();
  await state.sdk?.shutdown();
  await state.client?.shutdown();
}
