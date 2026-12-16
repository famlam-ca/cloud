import type { ExtractTablesWithRelations } from "drizzle-orm"
import type { PgDatabase } from "drizzle-orm/pg-core"
import type {
  PostgresJsDatabase,
  PostgresJsQueryResultHKT,
} from "drizzle-orm/postgres-js"
import type postgres from "postgres"

import type * as schema from "@/server/db/schema"

export type DB = PostgresJsDatabase<typeof schema> & {
  $client: postgres.Sql<Record<string, never>>
}

export type DBExecutor = PgDatabase<
  PostgresJsQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>

function isConstraintError(
  error: unknown,
  code: string,
  constraintName: string,
): boolean {
  let current: unknown = error

  while (typeof current === "object" && current !== null) {
    if (
      "code" in current &&
      current.code === code &&
      "constraint_name" in current &&
      current.constraint_name === constraintName
    ) {
      return true
    }

    current = "cause" in current ? current.cause : null
  }

  return false
}

export function isUniqueConstraintError(
  error: unknown,
  constraintName: string,
): boolean {
  return isConstraintError(error, "23505", constraintName)
}

export function isForeignKeyViolationError(
  error: unknown,
  constraintName: string,
): boolean {
  return isConstraintError(error, "23503", constraintName)
}
