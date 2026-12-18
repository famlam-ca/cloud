import type { Icon as IconType } from "@tabler/icons-react"
import {
  IconBan,
  IconBell,
  IconBox,
  IconCalendarCancel,
  IconCalendarRepeat,
  IconCategory,
  IconDatabase,
  IconDatabaseExport,
  IconKey,
  IconListDetails,
  IconLogout,
  IconNetwork,
  IconServer2,
  IconSettings,
  IconShield,
  IconShieldLock,
  IconSitemap,
  IconUser,
  IconUserCheck,
  IconUserMinus,
  IconUserPlus,
  IconUserShield,
  IconUsersGroup,
  IconWall,
} from "@tabler/icons-react"
import { userSchema } from "better-auth"
import { createInsertSchema, createSelectSchema } from "drizzle-zod"
import type { LucideIcon } from "lucide-react"
import * as z from "zod"

import { selectInstanceFirewallRuleSchema } from "@/modules/instances/schemas/firewall-rule"
import type { InstancePowerActionEnum } from "@/modules/instances/schemas/instance"
import {
  instancePowerActionEnum,
  selectInstanceSchema,
} from "@/modules/instances/schemas/instance"
import { activityTable } from "@/server/db/schema"

type ActivityTypeConfig<T extends z.ZodType> = {
  icon: IconType | LucideIcon
  metadataSchema: T
  render: (metadata: z.infer<T>) => string
}

export const activityUserSchema = userSchema.pick({
  email: true,
  id: true,
  image: true,
  name: true,
})

const activityInstanceSchema = selectInstanceSchema.pick({
  hostname: true,
  id: true,
  organizationId: true,
})

function activityType<T extends z.ZodType>(
  config: ActivityTypeConfig<T>,
): ActivityTypeConfig<T> {
  return config
}

function powerActionActivityLabel(action: InstancePowerActionEnum) {
  switch (action) {
    case "reboot":
      return "Rebooted instance"
    case "shutdown":
      return "Shutdown instance"
    case "start":
      return "Started instance"
    case "stop":
      return "Stopped instance"
    default:
      return "Performed power action"
  }
}

const adminNamedSchema = z.object({ name: z.string() })

const securityGroupNamedSchema = z.object({ name: z.string() })

const templateBuildSchema = z.object({ name: z.string(), vmid: z.number() })

const adminQueueJobSchema = z.object({
  jobId: z.string(),
  queue: z.string(),
})

export const activityRegistry = {
  access_binding_added: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      instanceHostname: z.string().nullable(),
      instanceId: z.string().nullable(),
      memberName: z.string(),
      role: z.string(),
    }),
    render: (m) =>
      `Assigned role ${m.role} to ${m.memberName}${
        m.instanceHostname ? ` on ${m.instanceHostname}` : ""
      }`,
  }),
  access_binding_removed: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      instanceHostname: z.string().nullable(),
      instanceId: z.string().nullable(),
      memberName: z.string(),
      role: z.string(),
    }),
    render: (m) =>
      `Removed role ${m.role} from ${m.memberName}${
        m.instanceHostname ? ` on ${m.instanceHostname}` : ""
      }`,
  }),
  access_member_role_changed: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      from: z.string(),
      memberName: z.string(),
      to: z.string(),
    }),
    render: (m) => `Changed ${m.memberName} from ${m.from} to ${m.to}`,
  }),
  access_override_removed: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      effect: z.enum(["allow", "deny"]),
      instanceHostname: z.string().nullable(),
      instanceId: z.string().nullable(),
      memberName: z.string(),
      permission: z.string(),
    }),
    render: (m) =>
      `Removed ${m.effect} override for ${m.permission} from ${m.memberName}${
        m.instanceHostname ? ` on ${m.instanceHostname}` : ""
      }`,
  }),
  access_override_set: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      effect: z.enum(["allow", "deny"]),
      instanceHostname: z.string().nullable(),
      instanceId: z.string().nullable(),
      memberName: z.string(),
      permission: z.string(),
    }),
    render: (m) =>
      `Set ${m.effect} override for ${m.permission} on ${m.memberName}${
        m.instanceHostname ? ` (${m.instanceHostname})` : ""
      }`,
  }),
  access_role_created: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      permissions: z.number(),
      roleName: z.string(),
    }),
    render: (m) => `Created role ${m.roleName}`,
  }),
  access_role_deleted: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      members: z.number(),
      roleName: z.string(),
    }),
    render: (m) => `Deleted role ${m.roleName}`,
  }),
  access_role_updated: activityType({
    icon: IconShieldLock,
    metadataSchema: z.object({
      added: z.array(z.string()),
      removed: z.array(z.string()),
      roleName: z.string(),
    }),
    render: (m) => `Updated role ${m.roleName}`,
  }),
  activity_cleanup_completed: {
    icon: IconCalendarRepeat,
    metadataSchema: z.object({
      deleted: z.number(),
    }),
    render: () => "Completed activity cleanup",
  },
  activity_cleanup_failed: {
    icon: IconCalendarCancel,
    metadataSchema: z.object({
      error: z.string(),
    }),
    render: () => "Failed activity cleanup",
  },
  api_key_created: activityType({
    icon: IconKey,
    metadataSchema: z.object({ keyName: z.string() }),
    render: (m) => `Created API key ${m.keyName}`,
  }),
  api_key_revoked: activityType({
    icon: IconKey,
    metadataSchema: z.object({ keyName: z.string() }),
    render: (m) => `Revoked API key ${m.keyName}`,
  }),
  backup_schedulers_reconciled: activityType({
    icon: IconDatabaseExport,
    metadataSchema: z.object({
      added: z.number(),
      removed: z.number(),
    }),
    render: (m) => `Reconciled backup schedules (+${m.added} / -${m.removed})`,
  }),
  firewall_rule_created: {
    icon: IconWall,
    metadataSchema: z.object({}),
    render: () => "Created firewall rule",
  },
  firewall_rule_deleted: {
    icon: IconWall,
    metadataSchema: z.object({}),
    render: () => "Deleted firewall rule",
  },
  firewall_rule_reordered: {
    icon: IconWall,
    metadataSchema: z.object({
      ruleIds: z.array(z.uuid()),
    }),
    render: () => "Reordered firewall rules",
  },
  firewall_rule_updated: {
    icon: IconWall,
    metadataSchema: z.object({
      after: selectInstanceFirewallRuleSchema.partial(),
      before: selectInstanceFirewallRuleSchema.partial(),
    }),
    render: () => "Updated firewall rule",
  },
  firewall_sync_completed: {
    icon: IconWall,
    metadataSchema: z.object({}),
    render: () => "Completed firewall sync",
  },
  firewall_sync_failed: {
    icon: IconWall,
    metadataSchema: z.object({
      error: z.string(),
    }),
    render: () => "Failed firewall sync",
  },
  firewall_sync_retry_requested: {
    icon: IconWall,
    metadataSchema: z.object({}),
    render: () => "Retrying firewall sync",
  },
  instance_backup_deleted: activityType({
    icon: IconDatabaseExport,
    metadataSchema: z.object({
      instance: activityInstanceSchema,
      volid: z.string(),
    }),
    render: () => "Deleted a backup",
  }),
  instance_backup_failed: {
    icon: IconDatabaseExport,
    metadataSchema: z.object({
      error: z.string(),
      instance: activityInstanceSchema,
    }),
    render: () => "Failed instance backup",
  },
  instance_backup_requested: {
    icon: IconDatabaseExport,
    metadataSchema: z.object({ instance: activityInstanceSchema }),
    render: () => "Requested an immediate backup",
  },
  instance_backup_updated: activityType({
    icon: IconDatabaseExport,
    metadataSchema: z.object({
      enabled: z.boolean(),
      instance: activityInstanceSchema,
    }),
    render: (m) => (m.enabled ? "Enabled backups" : "Disabled backups"),
  }),
  instance_created: {
    icon: IconServer2,
    metadataSchema: z.object({
      instance: activityInstanceSchema,
    }),
    render: () => "Created instance",
  },
  instance_deleted: {
    icon: IconServer2,
    metadataSchema: z.object({}),
    render: () => "Deleted instance",
  },
  instance_deletion_failed: {
    icon: IconServer2,
    metadataSchema: z.object({
      error: z.string(),
      instance: activityInstanceSchema,
    }),
    render: () => "Failed instance deletion",
  },
  instance_deletion_requested: {
    icon: IconServer2,
    metadataSchema: z.object({
      instance: activityInstanceSchema,
    }),
    render: () => "Requested instance deletion",
  },
  instance_internet_access_toggled: activityType({
    icon: IconServer2,
    metadataSchema: z.object({
      enabled: z.boolean(),
      instance: activityInstanceSchema,
    }),
    render: (m) =>
      m.enabled ? "Enabled internet access" : "Disabled internet access",
  }),
  instance_power_action_failed: {
    icon: IconServer2,
    metadataSchema: z.object({
      error: z.string(),
      instance: activityInstanceSchema,
    }),
    render: () => "Failed instance power action",
  },
  instance_power_action_requested: activityType({
    icon: IconServer2,
    metadataSchema: z.object({
      action: instancePowerActionEnum,
      instance: activityInstanceSchema,
    }),
    render: (m) => powerActionActivityLabel(m.action),
  }),
  instance_provisioning_failed: {
    icon: IconServer2,
    metadataSchema: z.object({
      error: z.string(),
      instance: activityInstanceSchema,
    }),
    render: () => "Instance provisioning failed",
  },
  instance_updated: {
    icon: IconServer2,
    metadataSchema: z.object({}),
    render: () => "Updated instance",
  },
  invitation_accepted: activityType({
    icon: IconUserPlus,
    metadataSchema: z.object({ role: z.string() }),
    render: (m) => `Joined the organization as ${m.role}`,
  }),
  invitation_cancelled: activityType({
    icon: IconUserMinus,
    metadataSchema: z.object({ email: z.email() }),
    render: (m) => `Cancelled the invitation for ${m.email}`,
  }),
  invitation_declined: activityType({
    icon: IconUserMinus,
    metadataSchema: z.object({}),
    render: () => "Declined an invitation",
  }),
  invitation_sent: activityType({
    icon: IconUserPlus,
    metadataSchema: z.object({
      email: z.string(),
      role: z.string(),
    }),
    render: (m) => `Invited ${m.email} as ${m.role}`,
  }),
  ip_allocation_released: activityType({
    icon: IconNetwork,
    metadataSchema: z.object({ ipAddress: z.string() }),
    render: (m) => `Released IP address ${m.ipAddress}`,
  }),
  member_removed: activityType({
    icon: IconUserMinus,
    metadataSchema: z.object({ memberName: z.string() }),
    render: (m) => `Removed ${m.memberName} from the organization`,
  }),
  network_updated: activityType({
    icon: IconSitemap,
    metadataSchema: adminNamedSchema,
    render: (m) => `Updated network ${m.name}`,
  }),
  notification_deleted: activityType({
    icon: IconBell,
    metadataSchema: z.object({ title: z.string() }),
    render: (m) => `Deleted notification "${m.title}"`,
  }),
  notification_expired: activityType({
    icon: IconBell,
    metadataSchema: z.object({ title: z.string() }),
    render: (m) => `Notification "${m.title}" expired`,
  }),
  notification_published: activityType({
    icon: IconBell,
    metadataSchema: z.object({ title: z.string() }),
    render: (m) => `Published notification "${m.title}"`,
  }),
  notification_updated: activityType({
    icon: IconBell,
    metadataSchema: z.object({ title: z.string() }),
    render: (m) => `Updated notification "${m.title}"`,
  }),
  organization_deleted: activityType({
    icon: IconUsersGroup,
    metadataSchema: adminNamedSchema,
    render: (m) => `Deleted organization ${m.name}`,
  }),
  organization_logo_updated: activityType({
    icon: IconUsersGroup,
    metadataSchema: z.object({ removed: z.boolean() }),
    render: (m) =>
      m.removed
        ? "Removed the organization logo"
        : "Changed the organization logo",
  }),
  organization_renamed: activityType({
    icon: IconUsersGroup,
    metadataSchema: z.object({ from: z.string(), to: z.string() }),
    render: (m) => `Renamed organization ${m.from} to ${m.to}`,
  }),
  os_category_created: activityType({
    icon: IconCategory,
    metadataSchema: adminNamedSchema,
    render: (m) => `Added OS category ${m.name}`,
  }),
  os_category_deleted: activityType({
    icon: IconCategory,
    metadataSchema: adminNamedSchema,
    render: (m) => `Deleted OS category ${m.name}`,
  }),
  os_category_updated: activityType({
    icon: IconCategory,
    metadataSchema: adminNamedSchema,
    render: (m) => `Updated OS category ${m.name}`,
  }),
  os_family_created: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Added OS family ${m.name}`,
  }),
  os_family_deleted: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Deleted OS family ${m.name}`,
  }),
  os_family_updated: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Updated OS family ${m.name}`,
  }),
  os_release_created: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Added release ${m.name}`,
  }),
  os_release_deleted: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Deleted release ${m.name}`,
  }),
  os_release_updated: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Updated release ${m.name}`,
  }),
  platform_setting_updated: activityType({
    icon: IconSettings,
    metadataSchema: z.object({
      from: z.string(),
      key: z.string(),
      label: z.string(),
      to: z.string(),
    }),
    render: (m) => `Changed ${m.label} from ${m.from} to ${m.to}`,
  }),
  queue_job_prioritized: activityType({
    icon: IconListDetails,
    metadataSchema: adminQueueJobSchema,
    render: (m) => `Moved ${m.queue} job ${m.jobId} to the front of its queue`,
  }),
  queue_job_promoted: activityType({
    icon: IconListDetails,
    metadataSchema: adminQueueJobSchema,
    render: (m) => `Ran delayed ${m.queue} job ${m.jobId} now`,
  }),
  queue_job_removed: activityType({
    icon: IconListDetails,
    metadataSchema: adminQueueJobSchema,
    render: (m) => `Removed ${m.queue} job ${m.jobId}`,
  }),
  queue_job_retried: activityType({
    icon: IconListDetails,
    metadataSchema: adminQueueJobSchema,
    render: (m) => `Retried ${m.queue} job ${m.jobId}`,
  }),
  queue_paused: activityType({
    icon: IconListDetails,
    metadataSchema: z.object({ queue: z.string() }),
    render: (m) => `Paused the ${m.queue} queue`,
  }),
  queue_resumed: activityType({
    icon: IconListDetails,
    metadataSchema: z.object({ queue: z.string() }),
    render: (m) => `Resumed the ${m.queue} queue`,
  }),
  resource_plan_created: activityType({
    icon: IconBox,
    metadataSchema: adminNamedSchema,
    render: (m) => `Created resource plan ${m.name}`,
  }),
  resource_plan_deleted: activityType({
    icon: IconBox,
    metadataSchema: adminNamedSchema,
    render: (m) => `Deleted resource plan ${m.name}`,
  }),
  resource_plan_updated: activityType({
    icon: IconBox,
    metadataSchema: adminNamedSchema,
    render: (m) => `Updated resource plan ${m.name}`,
  }),
  security_group_attached: activityType({
    icon: IconShield,
    metadataSchema: z.object({
      groupName: z.string(),
      instance: activityInstanceSchema,
      securityGroupId: z.string(),
    }),
    render: (m) => `Attached security group ${m.groupName}`,
  }),
  security_group_created: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema,
    render: (m) => `Created security group ${m.name}`,
  }),
  security_group_deleted: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema,
    render: (m) => `Deleted security group ${m.name}`,
  }),
  security_group_detached: activityType({
    icon: IconShield,
    metadataSchema: z.object({
      groupName: z.string(),
      instance: activityInstanceSchema,
      securityGroupId: z.string(),
    }),
    render: (m) => `Detached security group ${m.groupName}`,
  }),
  security_group_rule_created: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema,
    render: (m) => `Added a rule to security group ${m.name}`,
  }),
  security_group_rule_deleted: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema,
    render: (m) => `Removed a rule from security group ${m.name}`,
  }),
  security_group_rule_updated: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema.extend({
      after: selectInstanceFirewallRuleSchema
        .omit({ instanceId: true })
        .partial(),
      before: selectInstanceFirewallRuleSchema
        .omit({ instanceId: true })
        .partial(),
    }),
    render: (m) => `Updated a rule in security group ${m.name}`,
  }),
  security_group_rules_reordered: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema.extend({
      ruleIds: z.array(z.string()),
    }),
    render: (m) => `Reordered the rules of security group ${m.name}`,
  }),
  security_group_sync_failed: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema.extend({ error: z.string() }),
    render: (m) => `Failed to sync security group ${m.name}`,
  }),
  security_group_sync_retry_requested: activityType({
    icon: IconShield,
    metadataSchema: securityGroupNamedSchema,
    render: (m) => `Retrying sync of security group ${m.name}`,
  }),
  security_group_updated: activityType({
    icon: IconShield,
    metadataSchema: z.object({
      descriptionChanged: z.boolean(),
      from: z.string(),
      name: z.string(),
    }),
    render: (m) =>
      m.from !== m.name
        ? `Renamed security group ${m.from} to ${m.name}`
        : `Updated security group ${m.name}`,
  }),
  ssh_key_deleted: {
    icon: IconKey,
    metadataSchema: z.object({}),
    render: () => "Deleted SSH key",
  },
  ssh_key_generated: {
    icon: IconKey,
    metadataSchema: z.object({}),
    render: () => "Generated SSH key",
  },
  ssh_key_imported: {
    icon: IconKey,
    metadataSchema: z.object({}),
    render: () => "Imported SSH key",
  },
  ssh_key_updated: {
    icon: IconKey,
    metadataSchema: z.object({}),
    render: () => "Updated SSH key",
  },
  template_build_failed: activityType({
    icon: IconDatabase,
    metadataSchema: templateBuildSchema.extend({ error: z.string() }),
    render: (m) => `Building template ${m.name} at VMID ${m.vmid} failed`,
  }),
  template_build_started: activityType({
    icon: IconDatabase,
    metadataSchema: templateBuildSchema,
    render: (m) => `Started building template ${m.name} at VMID ${m.vmid}`,
  }),
  template_built: activityType({
    icon: IconDatabase,
    metadataSchema: templateBuildSchema,
    render: (m) => `Built template ${m.name} at VMID ${m.vmid}`,
  }),
  template_created: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Created template ${m.name}`,
  }),
  template_deleted: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Deleted template ${m.name}`,
  }),
  template_updated: activityType({
    icon: IconDatabase,
    metadataSchema: adminNamedSchema,
    render: (m) => `Updated template ${m.name}`,
  }),
  user_banned: activityType({
    icon: IconBan,
    metadataSchema: z.object({
      name: z.string(),
      reason: z.string().nullable(),
    }),
    render: (m) => `Banned ${m.name}`,
  }),
  user_deleted: {
    icon: IconUser,
    metadataSchema: z.object({}),
    render: () => "Deleted user",
  },
  user_logged_in: activityType({
    icon: IconUser,
    metadataSchema: z.object({
      ipAddress: z.string().nullable().optional(),
      userAgent: z.string().nullable().optional(),
    }),
    render: (m) =>
      m.ipAddress ? `User logged in from ${m.ipAddress}` : "User logged in",
  }),
  user_role_changed: activityType({
    icon: IconUserShield,
    metadataSchema: z.object({
      from: z.string(),
      name: z.string(),
      to: z.string(),
    }),
    render: (m) =>
      `Changed ${m.name}'s platform role from ${m.from} to ${m.to}`,
  }),
  user_sessions_revoked: activityType({
    icon: IconLogout,
    metadataSchema: adminNamedSchema.extend({
      exceptCurrent: z.boolean().optional(),
    }),
    render: (m) =>
      m.exceptCurrent
        ? `Signed ${m.name} out everywhere else`
        : `Signed ${m.name} out everywhere`,
  }),
  user_unbanned: activityType({
    icon: IconUserCheck,
    metadataSchema: adminNamedSchema,
    render: (m) => `Unbanned ${m.name}`,
  }),
  user_updated: {
    icon: IconUser,
    metadataSchema: z.object({}),
    render: () => "Updated user",
  },
} satisfies Record<string, ActivityTypeConfig<z.ZodType>>

export type ActivityType = keyof typeof activityRegistry

/**
 * Reference types that org-scoped activity is filed under, with the label the
 * activity log uses to filter by them. Platform and cleanup entries have no
 * organization, so they are not listed.
 */
export const activityCategoryLabels = {
  instance: "Instances",
  organization: "Organization",
  security_group: "Security groups",
  ssh_key: "SSH keys",
  user: "Members & access",
} as const

export type ActivityCategory = keyof typeof activityCategoryLabels

export const activityCategorySchema = z.enum(
  Object.keys(activityCategoryLabels) as [
    ActivityCategory,
    ...ActivityCategory[],
  ],
)

const activityTypeKeys = Object.keys(activityRegistry) as [
  ActivityType,
  ...ActivityType[],
]
const activityTypeSchema = z.enum(activityTypeKeys)

const insertActivitySchema = createInsertSchema(activityTable, {
  type: activityTypeSchema,
})
export const selectActivitySchema = createSelectSchema(activityTable, {
  type: activityTypeSchema,
})

export type InsertActivity = z.infer<typeof insertActivitySchema>

export type Activity = z.infer<typeof selectActivitySchema>
export function parseActivityMetadata<T extends ActivityType>(
  type: T,
  metadata: unknown,
) {
  return activityRegistry[type].metadataSchema.parse(metadata) as z.infer<
    (typeof activityRegistry)[T]["metadataSchema"]
  >
}

export function renderActivity(
  item: Pick<Activity, "type" | "metadata">,
): string {
  const config = activityRegistry[item.type] as ActivityTypeConfig<z.ZodType>
  const metadata = config.metadataSchema.parse(item.metadata)
  return config.render(metadata)
}
