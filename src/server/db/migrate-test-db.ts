import { drizzle } from "drizzle-orm/postgres-js"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import { fileURLToPath } from "node:url"
import postgres from "postgres"

const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../drizzle", import.meta.url),
)

/**
 * Vitest global setup: brings the integration test database up to date before
 * any test runs. The `postgres-test` container keeps its data in memory, so it
 * is empty after every restart. Does nothing without TEST_DATABASE_URL (the
 * integration tests are skipped then) or when every migration is applied.
 */
export default async function migrateTestDb() {
  const url = process.env.TEST_DATABASE_URL
  if (!url) return

  // Silence the "already exists, skipping" notices of an up-to-date database.
  const conn = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await migrate(drizzle(conn), { migrationsFolder: MIGRATIONS_FOLDER })
  } catch (error) {
    throw new Error(
      "Could not migrate the test database. Is TEST_DATABASE_URL correct and the postgres-test container running?",
      { cause: error },
    )
  } finally {
    await conn.end()
  }
}
