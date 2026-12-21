import { loadEnv, redactUrl } from "@repo/core";
import { runMigrations } from "@repo/core/migrate";

const { DATABASE_URL } = loadEnv();
console.log(`Applying migrations to ${redactUrl(DATABASE_URL)} ...`);
await runMigrations(DATABASE_URL);
console.log("Migrations up to date.");
