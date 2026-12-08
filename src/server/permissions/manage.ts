import { getPermissionDefinition, isPermissionKey } from "./registry"
import type { PermissionKey } from "./registry"
import { effectivePermissions } from "./resolve"
import type { AccessInput } from "./resolve"

const OWNER_RANK = 3
const ADMIN_RANK = 2
const MEMBER_RANK = 1

export function roleRank(memberRoles: readonly string[]): number {
  if (memberRoles.includes("owner")) return OWNER_RANK
  if (memberRoles.includes("admin")) return ADMIN_RANK
  return MEMBER_RANK
}

export type ManageDenial =
  | "cannot-manage-self"
  | "target-outranks-you"
  | "target-is-owner"

/**
 * Wheather `granterRoles` may change the access of `targetRoles`.
 *
 * - Nobody edits their own access
 * - Owners can not be edited
 * - You can only edit members who rank below you
 */
export function manageDenial(args: {
  granterMemberId: string
  granterRoles: readonly string[]
  targetMemberId: string
  targetRoles: readonly string[]
}): ManageDenial | null {
  if (args.granterMemberId === args.targetMemberId) return "cannot-manage-self"
  const target = roleRank(args.targetRoles)
  if (target === OWNER_RANK) return "target-is-owner"
  if (target >= roleRank(args.granterRoles)) return "target-outranks-you"
  return null
}

/**
 * Which permissions of `rolePermissions` the granter does not hold at the
 * given scope. A binding or allow may only be created when this is empty, so
 * nobody can hand out more than they have.
 *
 * Permissions that do not apply at that scope (e.g. `instance:create` on an
 * instance) are ignored, because the resolver never grants then.
 */
export function missingForGrant(args: {
  granter: AccessInput
  instanceId?: string
  permissions: readonly string[]
}): PermissionKey[] {
  const held = effectivePermissions(args.granter, args.instanceId)
  const scope = args.instanceId === undefined ? "org" : "instance"

  const missing: PermissionKey[] = []
  for (const key of args.permissions) {
    if (!isPermissionKey(key)) continue
    if (!getPermissionDefinition(key).scopes.includes(scope)) continue
    if (!held.has(key)) missing.push(key)
  }
  return missing
}

export type RoleChangeDenial =
  | "cannot-change-own-role"
  | "last-owner"
  | "only-owners-change-roles"

/**
 * Whether the granter may set a member's base role (`owner`, `admin` or
 * `member`).
 *
 * - Only owners change base roles. Admins can still manage extra roles and
 *   overrides of plain members, but can not promote anyone to admin.
 * - Nobody changes their own base role.
 * - An organization always keeps at least one owner.
 */
export function roleChangeDenial(args: {
  granterMemberId: string
  granterRoles: readonly string[]
  ownerCount: number
  targetMemberId: string
  targetRoles: readonly string[]
}): RoleChangeDenial | null {
  if (!args.granterRoles.includes("owner")) return "only-owners-change-roles"
  if (args.granterMemberId === args.targetMemberId) {
    return "cannot-change-own-role"
  }
  if (args.targetRoles.includes("owner") && args.ownerCount <= 1) {
    return "last-owner"
  }
  return null
}
