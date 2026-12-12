export type PermissionScope = "org" | "instance"

interface PermissionDefinition {
  description: string
  label: string
  requires?: readonly string[]
  scopes: readonly PermissionScope[]
}

export const PERMISSIONS = {
  "access:invite": {
    description:
      "Invite existing users to the organization and cancel pending invitations",
    label: "Invite members",
    requires: ["access:read"],
    scopes: ["org"],
  },
  "access:manage": {
    description:
      "Change other members' access: assign roles and add allow/deny overrides",
    label: "Manage member access",
    requires: ["access:read"],
    scopes: ["org"],
  },
  "access:read": {
    description: "View members and their roles, assignments and overrides",
    label: "View member access",
    scopes: ["org"],
  },
  "activity:read": {
    description: "View the activity log entries you caused yourself",
    label: "View own activity",
    scopes: ["org"],
  },
  "apiKey:create": {
    description: "Create API keys (you can always see the keys you created)",
    label: "Create API keys",
    scopes: ["org"],
  },
  "apiKey:read": {
    description: "View all API keys in the organization",
    label: "View all API keys",
    scopes: ["org"],
  },
  "apiKey:revoke": {
    description: "Revoke any API key in the organization",
    label: "Revoke API keys",
    requires: ["apiKey:read"],
    scopes: ["org"],
  },
  "audit:read": {
    description: "View every entry in the organization's activity log",
    label: "View audit log",
    requires: ["activity:read"],
    scopes: ["org"],
  },
  "firewall:read": {
    description: "View an instance's firewall rules",
    label: "View firewall rules",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "firewall:write": {
    description: "Create, edit, reorder and delete firewall rules",
    label: "Manage firewall rules",
    requires: ["firewall:read"],
    scopes: ["instance", "org"],
  },
  "instance:backup": {
    description:
      "Turn scheduled backups on or off, run a backup now and delete backups",
    label: "Manage backups",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "instance:create": {
    description: "Create new instances",
    label: "Create instances",
    requires: ["instance:read"],
    scopes: ["org"],
  },
  "instance:credentials": {
    description: "Reveal an instance's login credentials",
    label: "Reveal credentials",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "instance:delete": {
    description: "Delete instances",
    label: "Delete instances",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "instance:power": {
    description: "Start, stop and restart instances",
    label: "Power actions",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "instance:read": {
    description: "See instances and their details",
    label: "View instances",
    scopes: ["instance", "org"],
  },
  "instance:restore": {
    description: "Restore instances that are pending deletion",
    label: "Restore instances",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "instance:update": {
    description: "Edit instance settings",
    label: "Edit instances",
    requires: ["instance:read"],
    scopes: ["instance", "org"],
  },
  "organization:delete": {
    description: "Delete the organization once it has no active instances left",
    label: "Delete organization",
    requires: ["organization:update"],
    scopes: ["org"],
  },
  "organization:update": {
    description: "Change the organization's name and logo",
    label: "Edit organization settings",
    scopes: ["org"],
  },
  "securityGroup:create": {
    description: "Create security groups",
    label: "Create security groups",
    requires: ["securityGroup:read"],
    scopes: ["org"],
  },
  "securityGroup:delete": {
    description: "Delete security groups that are not attached to any instance",
    label: "Delete security groups",
    requires: ["securityGroup:read"],
    scopes: ["org"],
  },
  "securityGroup:read": {
    description:
      "View the organization's security groups and their rules (attaching one to an instance also needs Manage firewall rules on that instance)",
    label: "View security groups",
    scopes: ["org"],
  },
  "securityGroup:update": {
    description:
      "Rename security groups and edit their rules (changes apply to every instance they are attached to)",
    label: "Edit security groups",
    requires: ["securityGroup:read"],
    scopes: ["org"],
  },
  "sshKey:create": {
    description: "Add SSH keys to the organization",
    label: "Add SSH keys",
    requires: ["sshKey:read"],
    scopes: ["org"],
  },
  "sshKey:delete": {
    description: "Delete SSH keys (affects every instance using the key)",
    label: "Delete SSH keys",
    requires: ["sshKey:read"],
    scopes: ["org"],
  },
  "sshKey:read": {
    description: "View the organization's SSH keys",
    label: "View SSH keys",
    scopes: ["org"],
  },
  "usage:read": {
    description: "View resource usage and quotas",
    label: "View usage",
    scopes: ["org"],
  },
} as const satisfies Record<string, PermissionDefinition>

export type PermissionKey = keyof typeof PERMISSIONS

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[]

export function isPermissionKey(value: string): value is PermissionKey {
  return Object.hasOwn(PERMISSIONS, value)
}

export function getPermissionDefinition(
  key: PermissionKey,
): PermissionDefinition {
  return PERMISSIONS[key]
}

export function getRequiredPermissions(
  key: PermissionKey,
): readonly PermissionKey[] {
  const definition: PermissionDefinition = getPermissionDefinition(key)
  return (definition.requires ?? []).filter(isPermissionKey)
}

export function permissionAppliesTo(
  key: PermissionKey,
  scope: PermissionScope,
): boolean {
  const definition: PermissionDefinition = getPermissionDefinition(key)
  return definition.scopes.includes(scope)
}

export function splitPermission(key: string): [string, string] {
  const idx = key.indexOf(":")
  return [key.slice(0, idx), key.slice(idx + 1)]
}

export function toStatements(
  keys: readonly PermissionKey[],
): Record<string, string[]> {
  const statements: Record<string, string[]> = {}
  for (const key of keys) {
    const [resource, action] = splitPermission(key)
    const actions = statements[resource] ?? []
    actions.push(action)
    statements[resource] = actions
  }
  return statements
}
