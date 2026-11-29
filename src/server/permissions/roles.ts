import { PERMISSION_KEYS } from "./registry"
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
    "instance:power",
    "instance:delete",
    "instance:restore",
    "instance:credentials",
    "firewall:read",
    "firewall:write",
  ],
  member: ["instance:read", "activity:read", "sshKey:read"],
  owner: PERMISSION_KEYS,
} as const satisfies Record<string, readonly PermissionKey[]>

export type SystemRole = keyof typeof SYSTEM_ROLE_PERMISSIONS

export const SYSTEM_ROLE_LABELS: Record<SystemRole, string> = {
  admin: "Admin",
  "instance-owner": "Instance owner",
  member: "User",
  owner: "Owner",
}
