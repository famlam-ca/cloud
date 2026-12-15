import { toORPCRouter } from "@orpc/trpc"

import { accountRouter } from "@/modules/account/api/routers/account"
import { activityRouter } from "@/modules/activity/api/routers/activity"
import { adminActivityRouter } from "@/modules/admin/api/routers/activity"
import { adminAllocationRouter } from "@/modules/admin/api/routers/allocation"
import { adminApiKeyRouter } from "@/modules/admin/api/routers/api-key"
import { adminCatalogImageRouter } from "@/modules/admin/api/routers/catalog-image"
import { adminFirewallRouter } from "@/modules/admin/api/routers/firewall"
import { adminInfraRouter } from "@/modules/admin/api/routers/infra"
import { adminInstanceRouter } from "@/modules/admin/api/routers/instance"
import { adminNetworkRouter } from "@/modules/admin/api/routers/network"
import { adminNotificationRouter } from "@/modules/admin/api/routers/notification"
import { adminOrganizationRouter } from "@/modules/admin/api/routers/organization"
import { adminOverviewRouter } from "@/modules/admin/api/routers/overview"
import { adminPlanRouter } from "@/modules/admin/api/routers/plan"
import { adminSecurityGroupRouter } from "@/modules/admin/api/routers/security-group"
import { adminSettingsRouter } from "@/modules/admin/api/routers/settings"
import { adminSetupRouter } from "@/modules/admin/api/routers/setup"
import { adminSSHKeyRouter } from "@/modules/admin/api/routers/ssh-key"
import { adminTemplateRouter } from "@/modules/admin/api/routers/template"
import { adminUserRouter } from "@/modules/admin/api/routers/user"
import { apiKeyRouter } from "@/modules/api-keys/api/routers/api-key"
import { operatingSystemRouter } from "@/modules/catalog/api/routers/operating-system"
import { resourcePlanRouter } from "@/modules/catalog/api/routers/resource-plan"
import { instanceBackupRouter } from "@/modules/instances/api/routers/backup"
import { firewallRuleRouter } from "@/modules/instances/api/routers/firewall-rule"
import { instanceRouter } from "@/modules/instances/api/routers/instance"
import { invitationRouter } from "@/modules/invitations/api/routers/invitation"
import { accessRouter } from "@/modules/members/api/routers/access"
import { networkRouter } from "@/modules/networking/api/routers/network"
import { notificationRouter } from "@/modules/notifications/api/routers/notification"
import { organizationRouter } from "@/modules/organizations/api/routers/organization"
import { securityGroupAttachmentRouter } from "@/modules/security-groups/api/routers/attachment"
import { securityGroupRouter } from "@/modules/security-groups/api/routers/security-group"
import { securityGroupRuleRouter } from "@/modules/security-groups/api/routers/security-group-rule"
import { sshKeyRouter } from "@/modules/ssh-keys/api/routers/ssh-key"

import { createCallerFactory, createTRPCRouter } from "./init"

/**
 * Session-only never part of the public REST API.
 * Changing it does not bump `API_VERSION`.
 */
const adminRouter = createTRPCRouter({
  activity: adminActivityRouter,
  allocation: adminAllocationRouter,
  apiKey: adminApiKeyRouter,
  catalogImage: adminCatalogImageRouter,
  firewall: adminFirewallRouter,
  infra: adminInfraRouter,
  instance: adminInstanceRouter,
  network: adminNetworkRouter,
  notification: adminNotificationRouter,
  organization: adminOrganizationRouter,
  overview: adminOverviewRouter,
  plan: adminPlanRouter,
  securityGroup: adminSecurityGroupRouter,
  settings: adminSettingsRouter,
  setup: adminSetupRouter,
  sshKey: adminSSHKeyRouter,
  template: adminTemplateRouter,
  user: adminUserRouter,
})

/** Everything the public REST API (/api/vN) exposes. */
const publicRouters = {
  access: accessRouter,
  account: accountRouter,
  activity: activityRouter,
  apiKey: apiKeyRouter,
  firewallRule: firewallRuleRouter,
  instance: instanceRouter,
  instanceBackup: instanceBackupRouter,
  invitation: invitationRouter,
  network: networkRouter,
  notification: notificationRouter,
  operatingSystem: operatingSystemRouter,
  organization: organizationRouter,
  resourcePlan: resourcePlanRouter,
  securityGroup: securityGroupRouter,
  securityGroupAttachment: securityGroupAttachmentRouter,
  securityGroupRule: securityGroupRuleRouter,
  sshKey: sshKeyRouter,
} satisfies Record<string, unknown> & { admin?: never }

export const appRouter = createTRPCRouter({
  ...publicRouters,
  admin: adminRouter,
})

export type AppRouter = typeof appRouter

export const createCaller = createCallerFactory(appRouter)

export const orpcRouter = toORPCRouter(createTRPCRouter(publicRouters))
