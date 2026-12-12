import {
  PERMISSIONS,
  getRequiredPermissions,
  isPermissionKey,
} from "@/server/permissions/registry"
import type { PermissionKey } from "@/server/permissions/registry"
import { SYSTEM_ROLE_LABELS } from "@/server/permissions/roles"

export function permissionLabel(key: string): string {
  return isPermissionKey(key) ? PERMISSIONS[key].label : key
}

export function roleLabel(role: string): string {
  const labels: Record<string, string> = SYSTEM_ROLE_LABELS
  return labels[role] ?? role
}

/** `"owner,admin"` -> `"Owner, Admin"` (member.role can hold several roles). */
export function memberRoleLabel(role: string): string {
  return role
    .split(",")
    .map((part) => roleLabel(part.trim()))
    .join(", ")
}

export function resourceLabel(resource: string): string {
  const labels: Record<string, string> = {
    access: "Member Access",
    activity: "Activity",
    apiKey: "API keys",
    audit: "Audit log",
    firewall: "Firewall",
    instance: "Instances",
    securityGroup: "Security groups",
    sshKey: "SSH keys",
    usage: "Usage",
  }
  return labels[resource] ?? resource
}

export function resourceOf(key: string): string {
  return key.split(":")[0] ?? key
}

export function groupByResource(keys: readonly string[]) {
  const groups = new Map<string, string[]>()
  for (const key of keys) {
    const resource = resourceOf(key)
    groups.set(resource, [...(groups.get(resource) ?? []), key])
  }
  return [...groups.entries()]
    .map(([resource, items]) => ({
      items: items.toSorted(),
      label: resourceLabel(resource),
      resource,
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label))
}

export const ALL_PERMISSIONS: PermissionKey[] = (
  Object.keys(PERMISSIONS) as PermissionKey[]
).toSorted(
  (a, b) =>
    resourceLabel(resourceOf(a)).localeCompare(resourceLabel(resourceOf(b))) ||
    a.localeCompare(b),
)

export function appliesToInstance(key: PermissionKey): boolean {
  const scopes: readonly string[] = PERMISSIONS[key].scopes
  return scopes.includes("instance")
}

export function dependentsOf(key: PermissionKey): PermissionKey[] {
  const result = new Set<PermissionKey>()
  function visit(target: PermissionKey) {
    for (const candidate of ALL_PERMISSIONS) {
      if (result.has(candidate)) continue
      if (getRequiredPermissions(candidate).includes(target)) {
        result.add(candidate)
        visit(candidate)
      }
    }
  }
  visit(key)
  return [...result]
}
