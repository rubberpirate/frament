import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./db.ts";

// Separate entry point (@repo/core/migrate): bundlers like Turbopack would try to bundle this folder path.
const MIGRATIONS_FOLDER = new URL("../../drizzle", import.meta.url).pathname;

/** Applies pending migrations in order. Already-applied ones are skipped, so running it twice is safe. */
export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, pool } = createDb(databaseUrl);
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}
