import { describe, expect, test } from "bun:test";
import { isAppError } from "../errors.ts";
import { createRateLimiter } from "./rate-limit.ts";

describe("createRateLimiter", () => {
  test("allows up to the limit per key and window, then rejects until the window resets", () => {
    let t = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
    limiter.hit("a");
    limiter.hit("a");
    limiter.hit("b");
    const error = (() => {
      try {
        limiter.hit("a");
      } catch (e) {
        return e;
      }
    })();
    expect(isAppError(error) && error.code).toBe("RATE_LIMITED");
    t = 1000;
    expect(() => limiter.hit("a")).not.toThrow();
  });
});
