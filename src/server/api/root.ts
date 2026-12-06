import { toORPCRouter } from "@orpc/trpc"

import { adminInstanceRouter } from "@/modules/admin/api/routers/instance"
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
    instance: adminInstanceRouter,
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
