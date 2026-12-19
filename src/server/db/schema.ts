import { isNotNull, isNull, relations, sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import {
  check,
  customType,
  foreignKey,
  index,
  pgEnum,
  pgTableCreator,
  primaryKey,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import type { PgColumnsBuilders } from "drizzle-orm/pg-core/columns/all"
import type * as z from "zod"

import type {
  ActivityType,
  activityUserSchema,
} from "@/modules/activity/schemas/activity"
import type { NotificationType } from "@/modules/notifications/schemas/notification"
import type { PermissionKey } from "@/server/permissions/registry"

export const createTable = pgTableCreator((name) => name)

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
})

export const notificationSeverityEnum = pgEnum("notification_severity", [
  "info",
  "warning",
  "critical",
])

export const notificationTable = createTable(
  "notification",
  (d) => ({
    body: d.text("body"),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    createdBy: d
      .text("created_by")
      .references(() => user.id, { onDelete: "set null" }),
    expiresAt: d.timestamp("expires_at"),
    href: d.text("href"),
    id: d.text("id").primaryKey(),
    metadata: d.jsonb("metadata").$type<Record<string, unknown>>(),
    publishedAt: d.timestamp("published_at").defaultNow().notNull(),
    severity: notificationSeverityEnum("severity").default("info").notNull(),
    title: d.text("title").notNull(),
    type: d.text("type").$type<NotificationType>().notNull(),
    userId: d
      .text("user_id")
      .references(() => user.id, { onDelete: "cascade" }),
  }),
  (t) => [
    index("notification_published_at_idx").on(t.publishedAt),
    index("notification_userId_published_at_idx").on(t.userId, t.publishedAt),
  ],
)

export const notificationReadTable = createTable(
  "notification_read",
  (d) => ({
    notificationId: d
      .text("notification_id")
      .notNull()
      .references(() => notificationTable.id, { onDelete: "cascade" }),
    readAt: d.timestamp("read_at").defaultNow().notNull(),
    userId: d
      .text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  }),
  (t) => [
    primaryKey({ columns: [t.notificationId, t.userId] }),
    index("notification_read_userId_idx").on(t.userId),
  ],
)

export const platformSettingTable = createTable("platform_setting", (d) => ({
  key: d.text("key").primaryKey(),
  updatedAt: d
    .timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  updatedBy: d
    .text("updated_by")
    .references(() => user.id, { onDelete: "set null" }),
  value: d.jsonb("value").$type<unknown>().notNull(),
}))

export const activityActorEnum = pgEnum("activity_actor", [
  "system",
  "user",
  "external",
])

export const activityChannelEnum = pgEnum("activity_channel", ["api", "worker"])

export const activityReferenceTypeEnum = pgEnum("activity_reference_type", [
  "activity",
  "instance",
  "security_group",
  "ssh_key",
  "user",
  "organization",
  "platform",
])

export const activityTable = createTable(
  "activity",
  (d) => ({
    actorId: d.text("actor_id"),
    actorSnapshot: d
      .jsonb("actor_snapshot")
      .$type<z.infer<typeof activityUserSchema>>(),
    actorType: activityActorEnum("actor_type").notNull(),
    channel: activityChannelEnum("channel").notNull(),
    id: d.uuid("id").primaryKey(),
    metadata: d.jsonb("metadata").$type<Record<string, unknown>>(),
    organizationId: d
      .text("organization_id")
      .references(() => organization.id, { onDelete: "cascade" }),
    referenceId: d.text("reference_id").notNull(),
    referenceType: activityReferenceTypeEnum("reference_type").notNull(),
    timestamp: d.timestamp("timestamp").defaultNow().notNull(),
    type: d.text("type").$type<ActivityType>().notNull(),
  }),
  (t) => [index("activity_timestamp_idx").on(t.timestamp)],
)

export const sshKeyTypeEnum = pgEnum("ssh_key_type", ["rsa", "ed25519"])

export const sshKeyTable = createTable(
  "ssh_key",
  (d) => ({
    comment: d.text("comment"),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    fingerprint: d.text("fingerprint").notNull(),
    id: d.text("id").primaryKey(),
    name: d.text("name").notNull(),
    organizationId: d
      .text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    publicKey: d.text("public_key").notNull(),
    type: sshKeyTypeEnum("type").notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    userId: d
      .text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  }),
  (t) => [
    index("ssh_key_organizationId_idx").on(t.organizationId),
    index("ssh_key_userId_idx").on(t.userId),
    uniqueIndex("ssh_key_name_idx").on(t.organizationId, t.name),
    uniqueIndex("ssh_key_fingerprint_idx").on(t.organizationId, t.fingerprint),
  ],
)

export const catalogImageTable = createTable("catalog_image", (d) => ({
  contentType: d.text("content_type").notNull(),
  createdAt: d.timestamp("created_at").defaultNow().notNull(),
  data: bytea("data").notNull(),
  id: d.text("id").primaryKey(),
  name: d.text("name").notNull(),
  sha256: d.text("sha256").unique().notNull(),
  size: d.integer("size").notNull(),
}))

export const operatingSystemCategoryTable = createTable(
  "operating_system_category",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    icon: d.text("icon"),
    id: d.text("id").primaryKey(),
    name: d.text("name").unique().notNull(),
    slug: d.text("slug").unique().notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }),
)

export const operatingSystemFamilyTable = createTable(
  "operating_system_family",
  (d) => ({
    categoryId: d.text("category_id").notNull(),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    icon: d.text("icon"),
    id: d.text("id").primaryKey(),
    name: d.text("name").notNull(),
    slug: d.text("slug").unique().notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }),
  (t) => [
    index("os_family_category_idx").on(t.categoryId),
    foreignKey({
      columns: [t.categoryId],
      foreignColumns: [operatingSystemCategoryTable.id],
      name: "os_family_category_fk",
    }).onDelete("restrict"),
  ],
)

export const operatingSystemReleaseTable = createTable(
  "operating_system_release",
  (d) => ({
    codename: d.text("codename"),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    familyId: d.text("family_id").notNull(),
    id: d.text("id").primaryKey(),
    isLts: d.boolean("is_lts").default(false).notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    version: d.text("version").notNull(),
  }),
  (t) => [
    index("os_release_family_idx").on(t.familyId),
    unique("os_release_family_id_version_uniq").on(t.familyId, t.version),
    foreignKey({
      columns: [t.familyId],
      foreignColumns: [operatingSystemFamilyTable.id],
      name: "os_release_family_fk",
    }).onDelete("restrict"),
  ],
)

export const operatingSystemStatusEnum = pgEnum("operating_system_status", [
  "active",
  "inactive",
  "deprecated",
])

export const operatingSystemTable = createTable(
  "operating_system",
  (d) => ({
    cloudInitEnabled: d.boolean("cloud_init_enabled").default(false).notNull(),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    id: d.text("id").primaryKey(),
    imageUrl: d.text("image_url"),
    name: d.text("name").notNull(),
    pveVmid: d.integer("pve_vmid").unique().notNull(),
    releaseId: d.text("release_id").notNull(),
    slug: d.text("slug").unique().notNull(),
    status: operatingSystemStatusEnum("status").notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }),
  (t) => [
    index("operating_system_name_idx").on(t.name),
    index("operating_system_release_idx").on(t.releaseId),
    index("operating_system_pveVmid_idx").on(t.pveVmid),
    foreignKey({
      columns: [t.releaseId],
      foreignColumns: [operatingSystemReleaseTable.id],
      name: "os_release_fk",
    }).onDelete("restrict"),
  ],
)

export const templateBuildStatusEnum = pgEnum("template_build_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
])

export const templateBuildStageEnum = pgEnum("template_build_stage", [
  "verifying",
  "downloading",
  "creating",
  "installing",
  "converting",
  "switching",
  "cleaning",
])

export const templateBuildTable = createTable(
  "template_build",
  (d) => ({
    activate: d.boolean("activate").default(true).notNull(),
    checksum: d.text("checksum"),
    checksumAlgorithm: d.text("checksum_algorithm"),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    deletePrevious: d.boolean("delete_previous").default(true).notNull(),
    diskStorage: d.text("disk_storage").notNull(),
    error: d.text("error"),
    finishedAt: d.timestamp("finished_at"),
    id: d.text("id").primaryKey(),
    imageUrl: d.text("image_url").notNull(),
    importStorage: d.text("import_storage").notNull(),
    importVolume: d.text("import_volume"),
    operatingSystemId: d
      .text("operating_system_id")
      .notNull()
      .references(() => operatingSystemTable.id, { onDelete: "cascade" }),
    previousVmid: d.integer("previous_vmid"),
    stage: templateBuildStageEnum("stage"),
    startedAt: d.timestamp("started_at"),
    startedBy: d
      .text("started_by")
      .references(() => user.id, { onDelete: "set null" }),
    status: templateBuildStatusEnum("status").default("queued").notNull(),
    targetVmid: d.integer("target_vmid").notNull(),
    vmCreatedAt: d.timestamp("vm_created_at"),
    warning: d.text("warning"),
  }),
  (t) => [
    index("template_build_os_created_idx").on(t.operatingSystemId, t.createdAt),
    uniqueIndex("template_build_active_os_uniq")
      .on(t.operatingSystemId)
      .where(sql`${t.status} in ('queued', 'running')`),
    uniqueIndex("template_build_active_vmid_uniq")
      .on(t.targetVmid)
      .where(sql`${t.status} in ('queued', 'running')`),
  ],
)

export const resourcePlanStatusEnum = pgEnum("resource_plan_status", [
  "active",
  "inactive",
  "deprecated",
])

export const resourcePlanTable = createTable(
  "resource_plan",
  (d) => ({
    cores: d.integer("cores").notNull(),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    description: d.text("description").notNull(),
    disk: d.integer("disk").notNull(),
    icon: d.text("icon"),
    id: d.text("id").primaryKey(),
    memory: d.integer("memory").notNull(),
    name: d.text("name").notNull(),
    slug: d.text("slug").unique().notNull(),
    status: resourcePlanStatusEnum("status").notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }),
  (t) => [index("resource_plan_slug_idx").on(t.slug)],
)

export const firewallRuleActionEnum = pgEnum("firewall_rule_action", [
  "ACCEPT",
  "DROP",
])
export const firewallRuleProtocolEnum = pgEnum("firewall_rule_protocol", [
  "tcp",
  "udp",
  "icmp",
  "any",
])
export const firewallRuleSourceTypeEnum = pgEnum("firewall_rule_source_type", [
  "cidr", // explicit sourceCidr, e.g. "203.0.113.4/32"
  "org", // owner's org IPSet, e.g. +org_9vv32...; sourceCidr must be null
  "any", // unrestricted, 0.0.0.0/0; sourceCidr must be null
])

function firewallRuleColumns(d: PgColumnsBuilders) {
  return {
    action: firewallRuleActionEnum("action").notNull(),
    comment: d.text("comment"),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    enabled: d.boolean("enabled").default(true).notNull(),
    id: d.text("id").primaryKey(),
    portRange: d.text("port_range"),
    priority: d.integer("priority").notNull(),
    protocol: firewallRuleProtocolEnum("protocol").notNull(),
    sourceCidr: d.text("source_cidr"),
    sourceType: firewallRuleSourceTypeEnum("source_type").notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }
}

function sourceCidrMatchesSourceType(t: {
  sourceCidr: AnyPgColumn
  sourceType: AnyPgColumn
}) {
  return check(
    "source_cidr_matches_source_type",
    sql`(${t.sourceType} = 'cidr' AND ${t.sourceCidr} IS NOT NULL) OR (${t.sourceType} != 'cidr' AND ${t.sourceCidr} IS NULL)`,
  )
}

export const instanceFirewallRuleTable = createTable(
  "instance_firewall_rule",
  (d) => ({
    ...firewallRuleColumns(d),
    instanceId: d
      .text("instance_id")
      .notNull()
      .references(() => instanceTable.id, { onDelete: "cascade" }),
  }),
  (t) => [
    index("instance_firewall_rule_instanceId_idx").on(t.instanceId),
    uniqueIndex("firewall_rule_instanceId_priority_idx").on(
      t.instanceId,
      t.priority,
    ),
    sourceCidrMatchesSourceType(t),
  ],
)

export const firewallSyncStatusEnum = pgEnum("firewall_sync_status", [
  "pending",
  "synced",
  "failed",
])
export const instanceStatusEnum = pgEnum("instance_status", [
  "queued",
  "provisioning",
  "starting",
  "running",
  "stopping",
  "stopped",
  "restarting",
  "pending_deletion",
  "deleting",
  "deleted",
  "failed",
])

export const backupStatusEnum = pgEnum("backup_status", [
  "running",
  "completed",
  "failed",
])

export const instanceTable = createTable(
  "instance",
  (d) => ({
    backupEnabled: d.boolean("backup_enabled").default(false).notNull(),
    backupLastError: d.text("backup_last_error"),
    backupLastRunAt: d.timestamp("backup_last_run_at"),
    backupLastStatus: backupStatusEnum("backup_last_status"),
    cores: d.integer("cores").notNull(),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    deletedAt: d.timestamp("deleted_at"),
    disk: d.integer("disk").notNull(),
    firewallSyncedAt: d.timestamp("firewall_synced_at"),
    firewallSyncError: d.text("firewall_sync_error"),
    firewallSyncStatus: firewallSyncStatusEnum("firewall_sync_status")
      .default("synced")
      .notNull(),
    hostname: d.text("hostname").notNull(),
    id: d.text("id").primaryKey(),
    internetAccess: d.boolean("internet_access").default(true).notNull(),
    memory: d.integer("memory").notNull(),
    networkId: d
      .text("network_id")
      .notNull()
      .references(() => networkTable.id, { onDelete: "cascade" }),
    operatingSystemId: d
      .text("operating_system_id")
      .notNull()
      .references(() => operatingSystemTable.id, { onDelete: "restrict" }),
    organizationId: d
      .text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    pveNode: d.text("pve_node").notNull(),
    pveVmid: d.integer("pve_vmid").notNull(),
    resourcePlanId: d
      .text("resource_plan_id")
      .notNull()
      .references(() => resourcePlanTable.id, { onDelete: "restrict" }),
    status: instanceStatusEnum("status").notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  }),
  (t) => [
    uniqueIndex("instance_pveVmid_active_idx")
      .on(t.pveVmid)
      .where(isNull(t.deletedAt)),
    index("instance_hostname_idx").on(t.hostname),
    index("instance_organizationId_idx").on(t.organizationId),
    index("instance_pveNode_idx").on(t.pveNode),
    index("instance_pveVmid_idx").on(t.pveVmid),
    index("instance_resourcePlanId_idx").on(t.resourcePlanId),
    unique("instance_id_organizationId_unique").on(t.id, t.organizationId),
  ],
)

export const securityGroupTable = createTable(
  "security_group",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    description: d.text("description"),
    id: d.text("id").primaryKey(),
    name: d.text("name").notNull(),
    organizationId: d
      .text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    pveName: d.text("pve_name").notNull(),
    syncedAt: d.timestamp("synced_at"),
    syncError: d.text("sync_error"),
    syncStatus: firewallSyncStatusEnum("sync_status")
      .default("pending")
      .notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }),
  (t) => [
    index("security_group_organizationId_idx").on(t.organizationId),
    uniqueIndex("security_group_pveName_idx").on(t.pveName),
    uniqueIndex("security_group_name_idx").on(t.organizationId, t.name),
    unique("security_group_id_organizationId_unique").on(
      t.id,
      t.organizationId,
    ),
  ],
)

export const securityGroupRuleTable = createTable(
  "security_group_rule",
  (d) => ({
    ...firewallRuleColumns(d),
    securityGroupId: d
      .text("security_group_id")
      .notNull()
      .references(() => securityGroupTable.id, { onDelete: "cascade" }),
  }),
  (t) => [
    index("security_group_rule_securityGroupId_idx").on(t.securityGroupId),
    uniqueIndex("security_group_rule_securityGroupId_priority_idx").on(
      t.securityGroupId,
      t.priority,
    ),
    sourceCidrMatchesSourceType(t),
  ],
)

export const instanceSecurityGroupTable = createTable(
  "instance_security_group",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    instanceId: d.text("instance_id").notNull(),
    organizationId: d.text("organization_id").notNull(),
    securityGroupId: d.text("security_group_id").notNull(),
  }),
  (t) => [
    primaryKey({ columns: [t.instanceId, t.securityGroupId] }),
    index("instance_security_group_securityGroupId_idx").on(t.securityGroupId),
    foreignKey({
      columns: [t.instanceId, t.organizationId],
      foreignColumns: [instanceTable.id, instanceTable.organizationId],
      name: "instance_security_group_instance_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.securityGroupId, t.organizationId],
      foreignColumns: [
        securityGroupTable.id,
        securityGroupTable.organizationId,
      ],
      name: "instance_security_group_security_group_fk",
    }),
  ],
)

export const instanceSSHKeyTable = createTable(
  "instance_ssh_key",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    id: d.text("id").primaryKey(),
    instanceId: d
      .text("instance_id")
      .notNull()
      .references(() => instanceTable.id, { onDelete: "cascade" }),
    sshKeyId: d
      .text("ssh_key_id")
      .notNull()
      .references(() => sshKeyTable.id, { onDelete: "cascade" }),
  }),
  (t) => [
    index("instance_ssh_key_instanceId_idx").on(t.instanceId),
    index("instance_ssh_key_sshKeyId_idx").on(t.sshKeyId),
    uniqueIndex("instance_ssh_key_unique_idx").on(t.instanceId, t.sshKeyId),
  ],
)

export const ipAllocationTable = createTable(
  "ip_allocation",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    gateway: d.inet("gateway").notNull(),
    id: d.text("id").primaryKey(),
    instanceId: d
      .text("instance_id")
      .references(() => instanceTable.id, { onDelete: "set null" }),
    ipAddress: d.inet("ip_address").unique().notNull(),
    isPrimary: d.boolean("is_primary").default(false).notNull(),
    macAddress: d.macaddr("mac_address").unique(),
    networkId: d
      .text("network_id")
      .notNull()
      .references(() => networkTable.id, { onDelete: "restrict" }),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  }),
  (t) => [index("ip_allocation_ipAddress_idx").on(t.ipAddress)],
)

export const networkTable = createTable("network", (d) => ({
  cidr: d.integer("cidr").default(24).notNull(),
  createdAt: d.timestamp("created_at").defaultNow().notNull(),
  dhcpEnabled: d.boolean("dhcp_enabled").default(true).notNull(),
  dnsServers: d.text("dns_servers").array().notNull(),
  gateway: d.inet("gateway").notNull(),
  id: d.text("id").primaryKey(),
  name: d.text("name").unique().notNull(),
  network: d.inet("network").unique().notNull(),
  updatedAt: d
    .timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  vlanId: d.integer("vlan_id").unique().notNull(),
}))

export const user = createTable(
  "user",
  (d) => ({
    banExpires: d.timestamp("ban_expires"),
    banned: d.boolean("banned").default(false),
    banReason: d.text("ban_reason"),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    defaultOrganizationId: d
      .text("default_organization_id")
      .references(() => organization.id, { onDelete: "set null" }),
    email: d.text("email").notNull().unique(),
    emailVerified: d.boolean("email_verified").default(false).notNull(),
    id: d.text("id").primaryKey(),
    image: d.text("image"),
    name: d.text("name").notNull(),
    role: d.text("role"),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  }),
  (t) => [
    index("user_name_idx").on(t.name),
    index("user_email_idx").on(t.email),
    index("user_defaultOrganizationId_idx").on(t.defaultOrganizationId),
  ],
)

export const account = createTable(
  "account",
  (d) => ({
    accessToken: d.text("access_token"),
    accessTokenExpiresAt: d.timestamp("access_token_expires_at"),
    accountId: d.text("account_id").notNull(),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    id: d.text("id").primaryKey(),
    idToken: d.text("id_token"),
    issuer: d.text("issuer"),
    password: d.text("password"),
    providerId: d.text("provider_id").notNull(),
    refreshToken: d.text("refresh_token"),
    refreshTokenExpiresAt: d.timestamp("refresh_token_expires_at"),
    scope: d.text("scope"),
    updatedAt: d
      .timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    userId: d
      .text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  }),
  (t) => [index("account_userId_idx").on(t.userId)],
)

export const verification = createTable(
  "verification",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    expiresAt: d.timestamp("expires_at").notNull(),
    id: d.text("id").primaryKey(),
    identifier: d.text("identifier").notNull(),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    value: d.text("value").notNull(),
  }),
  (t) => [index("verification_identifier_idx").on(t.identifier)],
)

export const organization = createTable("organization", (d) => ({
  createdAt: d.timestamp("created_at").defaultNow().notNull(),
  id: d.text("id").primaryKey(),
  logo: d.text("logo"),
  metadata: d.text("metadata"),
  name: d.text("name").notNull(),
  slug: d.text("slug").notNull().unique(),
}))

export const member = createTable(
  "member",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    id: d.text("id").primaryKey(),
    organizationId: d
      .text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    role: d.text("role").default("member").notNull(),
    userId: d
      .text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  }),
  (t) => [
    index("member_organizationId_idx").on(t.organizationId),
    index("member_userId_idx").on(t.userId),
  ],
)

export const invitation = createTable(
  "invitation",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    email: d.text("email").notNull(),
    expiresAt: d.timestamp("expires_at").notNull(),
    id: d.text("id").primaryKey(),
    inviterId: d
      .text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: d
      .text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    role: d.text("role"),
    status: d.text("status").default("pending").notNull(),
  }),
  (table) => [
    index("invitation_organizationId_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
  ],
)

export const apikey = createTable(
  "apikey",
  (d) => ({
    configId: d.text("config_id").default("default").notNull(),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    enabled: d.boolean("enabled").default(true),
    expiresAt: d.timestamp("expires_at"),
    id: d.text("id").primaryKey(),
    key: d.text("key").notNull(),
    lastRefillAt: d.timestamp("last_refill_at"),
    lastRequest: d.timestamp("last_request"),
    metadata: d.text("metadata"),
    name: d.text("name"),
    permissions: d.text("permissions"),
    prefix: d.text("prefix"),
    rateLimitEnabled: d.boolean("rate_limit_enabled").default(true),
    rateLimitMax: d.integer("rate_limit_max").default(10),
    rateLimitTimeWindow: d.integer("rate_limit_time_window").default(86400000),
    referenceId: d.text("reference_id").notNull(),
    refillAmount: d.integer("refill_amount"),
    refillInterval: d.integer("refill_interval"),
    remaining: d.integer("remaining"),
    requestCount: d.integer("request_count").default(0),
    start: d.text("start"),
    updatedAt: d.timestamp("updated_at").notNull(),
  }),
  (t) => [
    index("apikey_configId_idx").on(t.configId),
    index("apikey_referenceId_idx").on(t.referenceId),
    index("apikey_key_idx").on(t.key),
  ],
)

export const apiKeyCreatorTable = createTable(
  "apikey_creator",
  (d) => ({
    apiKeyId: d
      .text("api_key_id")
      .primaryKey()
      .references(() => apikey.id, { onDelete: "cascade" }),
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    userId: d
      .text("user_id")
      .references(() => user.id, { onDelete: "cascade" })
      .notNull(),
  }),
  (t) => [index("api_key_creator_userId_idx").on(t.userId)],
)

export const accessBindingTable = createTable(
  "access_binding",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    createdByUserId: d
      .text("created_by_user_id")
      .references(() => user.id, { onDelete: "set null" }),
    id: d.text("id").primaryKey(),
    instanceId: d
      .text("instance_id")
      .references(() => instanceTable.id, { onDelete: "cascade" }),
    memberId: d
      .text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    role: d.text("role").notNull(),
  }),
  (t) => [
    index("access_binding_instanceId_idx").on(t.instanceId),
    index("access_binding_memberId_idx").on(t.memberId),
    uniqueIndex("access_binding_instance_unique_idx")
      .on(t.memberId, t.role, t.instanceId)
      .where(isNotNull(t.instanceId)),
    uniqueIndex("access_binding_org_unique_idx")
      .on(t.memberId, t.role)
      .where(isNull(t.instanceId)),
  ],
)

export const accessOverrideTable = createTable(
  "access_override",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    createdByUserId: d
      .text("created_by_user_id")
      .references(() => user.id, { onDelete: "set null" }),
    effect: d.text("effect").$type<"allow" | "deny">().notNull(),
    id: d.text("id").primaryKey(),
    instanceId: d
      .text("instance_id")
      .references(() => instanceTable.id, { onDelete: "cascade" }),
    memberId: d
      .text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    permission: d.text("permission").$type<PermissionKey>().notNull(),
    reason: d.text("reason"),
  }),
  (t) => [
    check(
      "access_override_effect_check",
      sql`${t.effect} in ('allow', 'deny')`,
    ),
    index("access_override_instanceId_idx").on(t.instanceId),
    index("access_override_memberId_idx").on(t.memberId),
    uniqueIndex("access_override_instance_unique_idx")
      .on(t.memberId, t.permission, t.instanceId)
      .where(isNotNull(t.instanceId)),
    uniqueIndex("access_override_org_unique_idx")
      .on(t.memberId, t.permission)
      .where(isNull(t.instanceId)),
  ],
)

export const accessRoleTable = createTable(
  "access_role",
  (d) => ({
    createdAt: d.timestamp("created_at").defaultNow().notNull(),
    createdByUserId: d
      .text("created_by_user_id")
      .references(() => user.id, { onDelete: "set null" }),
    description: d.text("description"),
    id: d.text("id").primaryKey(),
    name: d.text("name").notNull(),
    organizationId: d
      .text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    permissions: d.jsonb("permissions").$type<string[]>().notNull(),
    systemKey: d.text("system_key"),
    updatedAt: d
      .timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  }),
  (t) => [
    index("access_role_organizationId_idx").on(t.organizationId),
    uniqueIndex("access_role_name_unique_idx").on(
      t.organizationId,
      sql`lower(${t.name})`,
    ),
    uniqueIndex("access_role_system_unique_idx")
      .on(t.organizationId, t.systemKey)
      .where(isNotNull(t.systemKey)),
  ],
)

export const userRelations = relations(user, ({ many }) => ({
  accounts: many(account),
  invitations: many(invitation),
  members: many(member),
  sshKeys: many(sshKeyTable),
}))

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}))

export const organizationRelations = relations(organization, ({ many }) => ({
  invitations: many(invitation),
  members: many(member),
}))

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
}))

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}))

export const sshKeyRelations = relations(sshKeyTable, ({ many, one }) => ({
  instanceSSHKeys: many(instanceSSHKeyTable),
  organization: one(organization, {
    fields: [sshKeyTable.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [sshKeyTable.userId],
    references: [user.id],
  }),
}))

export const instanceRelations = relations(instanceTable, ({ many, one }) => ({
  instanceSSHKeys: many(instanceSSHKeyTable),
  ipAllocations: many(ipAllocationTable),
  network: one(networkTable, {
    fields: [instanceTable.networkId],
    references: [networkTable.id],
  }),
  operatingSystem: one(operatingSystemTable, {
    fields: [instanceTable.operatingSystemId],
    references: [operatingSystemTable.id],
  }),
  organization: one(organization, {
    fields: [instanceTable.organizationId],
    references: [organization.id],
  }),
  resourcePlan: one(resourcePlanTable, {
    fields: [instanceTable.resourcePlanId],
    references: [resourcePlanTable.id],
  }),
  securityGroups: many(instanceSecurityGroupTable),
  sshKeys: many(instanceSSHKeyTable),
}))

export const instanceSSHKeyRelations = relations(
  instanceSSHKeyTable,
  ({ one }) => ({
    instance: one(instanceTable, {
      fields: [instanceSSHKeyTable.instanceId],
      references: [instanceTable.id],
    }),
    sshKey: one(sshKeyTable, {
      fields: [instanceSSHKeyTable.sshKeyId],
      references: [sshKeyTable.id],
    }),
  }),
)

export const operatingSystemCategoryRelations = relations(
  operatingSystemCategoryTable,
  ({ many }) => ({
    families: many(operatingSystemFamilyTable),
  }),
)

export const operatingSystemFamilyRelations = relations(
  operatingSystemFamilyTable,
  ({ many, one }) => ({
    category: one(operatingSystemCategoryTable, {
      fields: [operatingSystemFamilyTable.categoryId],
      references: [operatingSystemCategoryTable.id],
    }),
    releases: many(operatingSystemReleaseTable),
  }),
)

export const operatingSystemReleaseRelations = relations(
  operatingSystemReleaseTable,
  ({ many, one }) => ({
    family: one(operatingSystemFamilyTable, {
      fields: [operatingSystemReleaseTable.familyId],
      references: [operatingSystemFamilyTable.id],
    }),
    operatingSystems: many(operatingSystemTable),
  }),
)

export const operatingSystemRelations = relations(
  operatingSystemTable,
  ({ many, one }) => ({
    builds: many(templateBuildTable),
    release: one(operatingSystemReleaseTable, {
      fields: [operatingSystemTable.releaseId],
      references: [operatingSystemReleaseTable.id],
    }),
  }),
)

export const templateBuildRelations = relations(
  templateBuildTable,
  ({ one }) => ({
    operatingSystem: one(operatingSystemTable, {
      fields: [templateBuildTable.operatingSystemId],
      references: [operatingSystemTable.id],
    }),
    starter: one(user, {
      fields: [templateBuildTable.startedBy],
      references: [user.id],
    }),
  }),
)

export const resourcePlanRelations = relations(
  resourcePlanTable,
  ({ many }) => ({
    instances: many(instanceTable),
  }),
)

export const ipAllocationRelations = relations(
  ipAllocationTable,
  ({ one }) => ({
    instance: one(instanceTable, {
      fields: [ipAllocationTable.instanceId],
      references: [instanceTable.id],
    }),
    network: one(networkTable, {
      fields: [ipAllocationTable.networkId],
      references: [networkTable.id],
    }),
  }),
)

export const networkRelations = relations(networkTable, ({ many }) => ({
  instances: many(instanceTable),
  ipAllocations: many(ipAllocationTable),
}))

export const securityGroupRelations = relations(
  securityGroupTable,
  ({ many, one }) => ({
    attachments: many(instanceSecurityGroupTable),
    organization: one(organization, {
      fields: [securityGroupTable.organizationId],
      references: [organization.id],
    }),
    rules: many(securityGroupRuleTable),
  }),
)

export const securityGroupRuleRelations = relations(
  securityGroupRuleTable,
  ({ one }) => ({
    securityGroup: one(securityGroupTable, {
      fields: [securityGroupRuleTable.securityGroupId],
      references: [securityGroupTable.id],
    }),
  }),
)

export const instanceSecurityGroupRelations = relations(
  instanceSecurityGroupTable,
  ({ one }) => ({
    instance: one(instanceTable, {
      fields: [instanceSecurityGroupTable.instanceId],
      references: [instanceTable.id],
    }),
    securityGroup: one(securityGroupTable, {
      fields: [instanceSecurityGroupTable.securityGroupId],
      references: [securityGroupTable.id],
    }),
  }),
)
