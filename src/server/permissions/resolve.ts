import {
  PERMISSION_KEYS,
  getRequiredPermissions,
  isPermissionKey,
  permissionAppliesTo,
} from "./registry"
import type { PermissionKey } from "./registry"

/**
 * Azure-RBAC style:
 * - A role is a named set of permissions.
 * - A binding gives a member a role, either org-wide (`instanceId: null`) or on
 *   one instance.
 * - An override allows or denies a single permission, org-wide or on one
 *   instance.
 * - Deny always wins over allow.
 */

export interface AccessBinding {
  instanceId: string | null
  role: string
}

export interface AccessOverride {
  effect: "allow" | "deny"
  instanceId: string | null
  permission: PermissionKey
}

export interface AccessInput {
  bindings: readonly AccessBinding[]
  memberRoles: readonly string[]
  overrides: readonly AccessOverride[]
  roles: Readonly<Record<string, readonly string[]>>
}

/**
 * Everything the member can do.
 *
 * - Without `instanceId` this is the org-wide answer ("on all instances"):
 *   only org-level grants count.
 * - With `instanceId` it is the answer for that one instance: org-level grants
 *   plus grants bound to that instance. Only permissions that can apply to an
 *   instance are returned (`instance:create` never is).
 */
export function effectivePermissions(
  input: AccessInput,
  instanceId?: string,
): Set<PermissionKey> {
  const scope = instanceId === undefined ? "org" : "instance"
  const appliesHere = (key: PermissionKey) => permissionAppliesTo(key, scope)

  // Owners can never be locked out, so overrides and bindings do not matter.
  if (input.memberRoles.includes("owner")) {
    return new Set(PERMISSION_KEYS.filter(appliesHere))
  }

  const isRelevant = (boundTo: string | null) =>
    boundTo === null || (instanceId !== undefined && boundTo === instanceId)

  const granted = new Set<PermissionKey>()
  const denied = new Set<PermissionKey>()

  function grantRole(role: string) {
    for (const key of input.roles[role] ?? []) {
      if (isPermissionKey(key)) granted.add(key)
    }
  }

  for (const role of input.memberRoles) grantRole(role)

  for (const binding of input.bindings) {
    if (isRelevant(binding.instanceId)) grantRole(binding.role)
  }

  for (const override of input.overrides) {
    if (!isRelevant(override.instanceId)) continue
    if (override.effect === "allow") granted.add(override.permission)
    else denied.add(override.permission)
  }

  const effective = new Set<PermissionKey>(
    [...granted].filter((key) => !denied.has(key) && appliesHere(key)),
  )

  // Drop anything whose prerequisites are not effective, repeating until stable
  // (removing `instance:read` removes `firewall:read`, which removes
  // `firewall:write`).
  let changed: boolean = true
  while (changed) {
    changed = false
    for (const key of effective) {
      const missing = getRequiredPermissions(key).some(
        (required) => !effective.has(required),
      )
      if (missing) {
        effective.delete(key)
        changed = true
      }
    }
  }

  return effective
}

export function can(
  input: AccessInput,
  permission: PermissionKey,
  instanceId?: string,
): boolean {
  return effectivePermissions(input, instanceId).has(permission)
}

/**
 * Which of the given instances the member has `permission` on. Use it to
 * build list queries: fetch the org's instance ids, filter them here, then
 * `inArray(instanceTable.id, result)`.
 */
export function accessibleInstanceIds(
  input: AccessInput,
  permission: PermissionKey,
  instanceIds: readonly string[],
): string[] {
  return instanceIds.filter((id) => can(input, permission, id))
}

/**
 * Filter a list of instances down to the ones the member has
 * `permission` on, without loading every instance first.
 *
 * - `all`: they have it org-wide. Show every instance except `exceptIds`
 *   (instances with an instance-scoped deny).
 * - `some`: they do not have it org-wide. Show only `ids` (instances where an
 *   instance-scoped binding or allow gives it to them).
 *
 * Only instances that appear in a binding or override can differ from the
 * org-wide answer.
 */
export type InstanceFilter =
  | { exceptIds: string[]; kind: "all" }
  | { ids: string[]; kind: "some" }

export function instanceFilter(
  input: AccessInput,
  permission: PermissionKey,
): InstanceFilter {
  const mentioned = new Set<string>()
  for (const binding of input.bindings) {
    if (binding.instanceId) mentioned.add(binding.instanceId)
  }
  for (const override of input.overrides) {
    if (override.instanceId) mentioned.add(override.instanceId)
  }

  if (can(input, permission)) {
    return {
      exceptIds: [...mentioned].filter((id) => !can(input, permission, id)),
      kind: "all",
    }
  }

  return {
    ids: [...mentioned].filter((id) => can(input, permission, id)),
    kind: "some",
  }
}
