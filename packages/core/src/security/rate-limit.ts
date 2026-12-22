import { AppError } from "../errors.ts";

/**
 * Fixed-window counter per key, kept in memory. Good enough for one node (Docker Compose); a multi-node
 * deployment would back the same interface with Postgres or Redis.
 */
export function createRateLimiter(options: { limit: number; windowMs: number; now?: () => number }) {
  const now = options.now ?? Date.now;
  const windows = new Map<string, { start: number; count: number }>();

  return {
    /** Counts one hit for `key`; throws RATE_LIMITED once the window's limit is used up. */
    hit(key: string): void {
      const t = now();
      if (windows.size > 10_000) {
        for (const [k, w] of windows) if (t - w.start >= options.windowMs) windows.delete(k);
      }
      const current = windows.get(key);
      const window = current && t - current.start < options.windowMs ? current : { start: t, count: 0 };
      window.count += 1;
      windows.set(key, window);
      if (window.count > options.limit) {
        const retryAfterS = Math.ceil((window.start + options.windowMs - t) / 1000);
        throw new AppError("RATE_LIMITED", "Too many messages, please wait a moment", {
          details: { retryAfterS },
        });
      }
    },
  };
}
