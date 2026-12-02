import { eq } from "drizzle-orm"

import { db } from "@/server/db"
import {
  accessBindingTable,
  accessOverrideTable,
  accessRoleTable,
} from "@/server/db/schema"

import type { AccessInput } from "./resolve"
import { SYSTEM_ROLE_PERMISSIONS, isEditableSystemRole } from "./roles"

/** `member.role` can hold several roles separated by commas. */
export function parseMemberRoles(role: string): string[] {
  return role
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

export interface OrgRole {
  description: string | null
  key: string
  kind: "system" | "custom"
  modified: boolean
  name: string | null
  permissions: string[]
}

/**
 * Every role an organization can use: the built-in ones (with this
 * organization's changes applied to the editable ones) plus its custom roles.
 */
export async function loadOrgRoles(organizationId: string): Promise<OrgRole[]> {
  const rows = await db
    .select()
    .from(accessRoleTable)
    .where(eq(accessRoleTable.organizationId, organizationId))

  const overrides = new Map<string, string[]>()
  for (const row of rows) {
    if (row.systemKey && isEditableSystemRole(row.systemKey)) {
      overrides.set(row.systemKey, row.permissions)
    }
  }

  const system: OrgRole[] = Object.entries(SYSTEM_ROLE_PERMISSIONS).map(
    ([key, defaults]) => {
      const changed = overrides.get(key)
      return {
        description: null,
        key,
        kind: "system",
        modified: changed !== undefined,
        name: null,
        permissions: [...(changed ?? defaults)],
      }
    },
  )

  const custom: OrgRole[] = rows
    .filter((row) => row.systemKey === null)
    .map((row): OrgRole => ({
      description: row.description,
      key: row.id,
      kind: "custom",
      modified: false,
      name: row.name,
      permissions: row.permissions,
    }))
    .toSorted((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))

  return [...system, ...custom]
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

  const [bindings, overrides, orgRoles] = await Promise.all([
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
    loadOrgRoles(args.organizationId),
  ])

  return {
    bindings,
    memberRoles: parseMemberRoles(memberRow.role),
    overrides,
    roles: Object.fromEntries(orgRoles.map((r) => [r.key, r.permissions])),
  }
}
