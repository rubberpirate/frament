import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native/ONNX packages for local embeddings and the job queue must load from node_modules, not the bundle.
  serverExternalPackages: [
    "@huggingface/transformers",
    "onnxruntime-node",
    "pg-boss",
    "pino",
    "@opentelemetry/sdk-node",
    "@langfuse/otel",
    "@langfuse/tracing",
    "@langfuse/vercel-ai-sdk",
    "@langfuse/client",
  ],
};

export default nextConfig;
