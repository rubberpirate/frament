import { loadEnv, redactUrl, runMigrations } from "@repo/core";

const { DATABASE_URL } = loadEnv();
console.log(`Applying migrations to ${redactUrl(DATABASE_URL)} ...`);
await runMigrations(DATABASE_URL);
console.log("Migrations up to date.");
