import { toORPCRouter } from "@orpc/trpc"

import { adminActivityRouter } from "@/modules/admin/api/routers/activity"
import { adminAllocationRouter } from "@/modules/admin/api/routers/allocation"
import { adminApiKeyRouter } from "@/modules/admin/api/routers/api-key"
import { adminInfraRouter } from "@/modules/admin/api/routers/infra"
import { adminInstanceRouter } from "@/modules/admin/api/routers/instance"
import { adminNetworkRouter } from "@/modules/admin/api/routers/network"
import { adminNotificationRouter } from "@/modules/admin/api/routers/notification"
import { adminOrganizationRouter } from "@/modules/admin/api/routers/organization"
import { adminOverviewRouter } from "@/modules/admin/api/routers/overview"
import { adminPlanRouter } from "@/modules/admin/api/routers/plan"
import { adminSettingsRouter } from "@/modules/admin/api/routers/settings"
import { adminSSHKeyRouter } from "@/modules/admin/api/routers/ssh-key"
import { adminTemplateRouter } from "@/modules/admin/api/routers/template"
import { adminUserRouter } from "@/modules/admin/api/routers/user"
import { accessRouter } from "@/server/api/routers/access"
import { activityRouter } from "@/server/api/routers/activity"
import { apiKeyRouter } from "@/server/api/routers/api-key"
import { firewallRuleRouter } from "@/server/api/routers/firewall-rule"
import { instanceRouter } from "@/server/api/routers/instance"
import { invitationRouter } from "@/server/api/routers/invitation"
import { ipAllocationRouter } from "@/server/api/routers/ip-allocation"
import { networkRouter } from "@/server/api/routers/network"
import { notificationRouter } from "@/server/api/routers/notification"
import { operatingSystemRouter } from "@/server/api/routers/operating-system"
import { organizationRouter } from "@/server/api/routers/organization"
import { resourcePlanRouter } from "@/server/api/routers/resource-plan"
import { sshKeyRouter } from "@/server/api/routers/sshkey"

import { createCallerFactory, createTRPCRouter } from "./init"

export const appRouter = createTRPCRouter({
  access: accessRouter,
  activity: activityRouter,
  admin: createTRPCRouter({
    activity: adminActivityRouter,
    allocation: adminAllocationRouter,
    apiKey: adminApiKeyRouter,
    infra: adminInfraRouter,
    instance: adminInstanceRouter,
    network: adminNetworkRouter,
    notification: adminNotificationRouter,
    organization: adminOrganizationRouter,
    overview: adminOverviewRouter,
    plan: adminPlanRouter,
    settings: adminSettingsRouter,
    sshKey: adminSSHKeyRouter,
    template: adminTemplateRouter,
    user: adminUserRouter,
  }),
  apiKey: apiKeyRouter,
  firewallRule: firewallRuleRouter,
  instance: instanceRouter,
  invitation: invitationRouter,
  ipAllocation: ipAllocationRouter,
  network: networkRouter,
  notification: notificationRouter,
  operatingSystem: operatingSystemRouter,
  organization: organizationRouter,
  resourcePlan: resourcePlanRouter,
  sshKey: sshKeyRouter,
})

export type AppRouter = typeof appRouter

export const createCaller = createCallerFactory(appRouter)

export const orpcRouter = toORPCRouter(appRouter)
