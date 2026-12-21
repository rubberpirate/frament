// Only used by the Better Auth CLI to read our auth options when generating the Drizzle schema.
import { createAuth, createDb } from "@repo/core";

export const auth = createAuth({
  db: createDb("postgres://cli:cli@localhost:5432/cli").db,
  secret: "cli-only-secret-not-used-at-runtime-000",
  baseURL: "http://localhost:3000",
});
