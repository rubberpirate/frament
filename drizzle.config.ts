import { defineConfig } from "drizzle-kit";

// Each package owns its tables (e.g. leads live in capabilities/sales); all of them share one migration history.
export default defineConfig({
  dialect: "postgresql",
  schema: "./packages/*/src/**/*.schema.ts",
  out: "./packages/core/drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
