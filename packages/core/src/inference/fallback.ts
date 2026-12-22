import { APICallError, type LanguageModelMiddleware, wrapLanguageModel } from "ai";

/** How long a rate-limited or failing route is skipped before it is tried first again. */
export const COOLDOWN_MS = 60_000;

type Model = Extract<Parameters<typeof wrapLanguageModel>[0]["model"], { specificationVersion: "v4" }>;
export type Route = { key: string; model: Model };

/** Rate limits, exhausted credit, server errors and network failures move on to the next route; bad requests don't. */
export function shouldFallBack(error: unknown): boolean {
  if (!APICallError.isInstance(error)) return false;
  const status = error.statusCode;
  return status === undefined || status === 402 || status === 429 || status >= 500;
}

/**
 * Tries routes in order (e.g. several keys, then another provider) when a call fails before streaming starts.
 * A route that failed is put on cooldown so later calls don't pay for the same 429 again.
 */
export function withFallback(
  routes: Route[],
  cooldown: Map<string, number>,
  now: () => number = Date.now,
): Model {
  const [primary] = routes;
  if (!primary) throw new Error("withFallback needs at least one route");
  if (routes.length === 1) return primary.model;

  async function attempt<T>(call: (model: Model) => PromiseLike<T>): Promise<T> {
    const ready = routes.filter((r) => (cooldown.get(r.key) ?? 0) <= now());
    let lastError: unknown;
    for (const route of ready.length > 0 ? ready : routes) {
      try {
        return await call(route.model);
      } catch (error) {
        if (!shouldFallBack(error)) throw error;
        cooldown.set(route.key, now() + COOLDOWN_MS);
        lastError = error;
      }
    }
    throw lastError;
  }

  const middleware: LanguageModelMiddleware = {
    wrapGenerate: ({ params }) => attempt((m) => m.doGenerate(params)),
    wrapStream: ({ params }) => attempt((m) => m.doStream(params)),
  };
  return wrapLanguageModel({ model: primary.model, middleware });
}
