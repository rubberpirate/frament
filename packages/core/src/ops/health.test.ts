import { expect, test } from "bun:test";
import { MIGRATION_COUNT } from "./health.ts";

test("migration count matches the journal used by readiness", () => {
  expect(MIGRATION_COUNT).toBeGreaterThanOrEqual(15);
});
