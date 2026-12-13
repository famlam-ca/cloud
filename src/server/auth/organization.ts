import { asc, eq } from "drizzle-orm"

import { db } from "@/server/db"
import { member as memberTable, user as userTable } from "@/server/db/schema"

/**
 * The org a user's requests act on. Falls back to the user's default
 * org, then to any org they are still in, and is null only for users
 * without one.
 */
export async function resolveActiveOrganizationId(
  userId: string,
  preferredId?: string | null,
): Promise<string | null> {
  const memberships = await db
    .select({
      defaultOrganizationId: userTable.defaultOrganizationId,
      organizationId: memberTable.organizationId,
    })
    .from(memberTable)
    .innerJoin(userTable, eq(userTable.id, memberTable.userId))
    .where(eq(memberTable.userId, userId))
    .orderBy(asc(memberTable.createdAt))

  const ids = memberships.map((m) => m.organizationId)
  if (preferredId && ids.includes(preferredId)) return preferredId

  const defaultId = memberships[0]?.defaultOrganizationId
  if (defaultId && ids.includes(defaultId)) return defaultId

  return ids[0] ?? null
}
