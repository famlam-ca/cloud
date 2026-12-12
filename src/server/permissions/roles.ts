import { PERMISSION_KEYS, getRequiredPermissions } from "./registry"
import type { PermissionKey } from "./registry"

/**
 * Roles that ship with the platform, defined in code.
 *
 * - `owner`, `admin`, `member` are the Better Auth organization roles stored in
 *   `member.role`. `member` is shown as "User" in the UI.
 * - `instance-owner` is only ever used in an instance-scoped binding. It is
 *   granted automatically to whoever creates an instance.
 *
 * `owner` and `admin` are derived from the registry, so new permissions reach
 * them automatically.
 */
export const SYSTEM_ROLE_PERMISSIONS = {
  admin: PERMISSION_KEYS,
  "instance-owner": [
    "instance:read",
    "instance:update",
    "instance:backup",
    "instance:power",
    "instance:delete",
    "instance:restore",
    "instance:credentials",
    "firewall:read",
    "firewall:write",
  ],
  member: [
    "instance:read",
    "activity:read",
    "sshKey:read",
    "securityGroup:read",
  ],
  owner: PERMISSION_KEYS,
} as const satisfies Record<string, readonly PermissionKey[]>

export type SystemRole = keyof typeof SYSTEM_ROLE_PERMISSIONS

export const SYSTEM_ROLE_LABELS: Record<SystemRole, string> = {
  admin: "Admin",
  "instance-owner": "Instance owner",
  member: "User",
  owner: "Owner",
}

/**
 * Built-in roles an organization may change the permissions of. `owner` always
 * has everything and `admin` is fixed to everything, so admins can not lock
 * themselves or each other out by editing the role.
 */
export const EDITABLE_SYSTEM_ROLES = ["member", "instance-owner"] as const

export type EditableSystemRole = (typeof EDITABLE_SYSTEM_ROLES)[number]

export function isEditableSystemRole(key: string): key is EditableSystemRole {
  return (EDITABLE_SYSTEM_ROLES as readonly string[]).includes(key)
}

export function isSystemRole(key: string): key is SystemRole {
  return Object.hasOwn(SYSTEM_ROLE_PERMISSIONS, key)
}

/**
 * Adds every prerequisite of the given permissions (`firewall:write` pulls in
 * `firewall:read` and `instance:read`), sorted and without duplicates. Stored
 * roles are always saved like this, so what the matrix shows is what applies.
 */
export function withPrerequisites(
  permissions: readonly PermissionKey[],
): PermissionKey[] {
  const res = new Set<PermissionKey>()
  function visit(key: PermissionKey) {
    if (res.has(key)) return
    res.add(key)
    for (const required of getRequiredPermissions(key)) visit(required)
  }
  for (const key of permissions) visit(key)
  return PERMISSION_KEYS.filter((k) => res.has(k))
}
