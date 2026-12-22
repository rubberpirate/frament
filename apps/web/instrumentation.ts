export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { loadEnv, startTelemetry } = await import("@repo/core");
    await startTelemetry(loadEnv());
  }
}
