import { eq } from "drizzle-orm"

import { db } from "@/server/db"
import { accessBindingTable, accessOverrideTable } from "@/server/db/schema"

import type { AccessInput } from "./resolve"
import { SYSTEM_ROLE_PERMISSIONS } from "./roles"

/** `member.role` can hold several roles separated by commas. */
export function parseMemberRoles(role: string): string[] {
  return role
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

/**
 * Loads everything the resolver needs for one user.
 * Returns null when the user is not a member.
 */
export async function loadAccessInput(args: {
  organizationId: string
  userId: string
}): Promise<AccessInput | null> {
  const memberRow = await db.query.member.findFirst({
    columns: { id: true, role: true },
    where: (m, { and, eq }) =>
      and(eq(m.organizationId, args.organizationId), eq(m.userId, args.userId)),
  })

  if (!memberRow) return null

  const [bindings, overrides] = await Promise.all([
    db
      .select({
        instanceId: accessBindingTable.instanceId,
        role: accessBindingTable.role,
      })
      .from(accessBindingTable)
      .where(eq(accessBindingTable.memberId, memberRow.id)),
    db
      .select({
        effect: accessOverrideTable.effect,
        instanceId: accessOverrideTable.instanceId,
        permission: accessOverrideTable.permission,
      })
      .from(accessOverrideTable)
      .where(eq(accessOverrideTable.memberId, memberRow.id)),
  ])

  return {
    bindings,
    memberRoles: parseMemberRoles(memberRow.role),
    overrides,
    roles: SYSTEM_ROLE_PERMISSIONS,
  }
}
