import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import {
  and,
  count,
  desc,
  eq,
  gt,
  isNull,
  like,
  lte,
  ne,
  or,
  sql,
  sum,
} from "drizzle-orm"
import * as z from "zod"

import { selectActivitySchema } from "@/modules/activity/schemas/activity"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  activityTable,
  apikey as apikeyTable,
  instanceStatusEnum,
  instanceTable,
  ipAllocationTable,
  networkTable,
  notificationTable,
  operatingSystemTable,
  organization as organizationTable,
  resourcePlanTable,
  securityGroupTable,
  sshKeyTable,
  user as userTable,
} from "@/server/db/schema"

// Broadcasts that are live right now (published, not expired).
const activeNotification = and(
  lte(notificationTable.publishedAt, sql`now()`),
  or(
    isNull(notificationTable.expiresAt),
    gt(notificationTable.expiresAt, sql`now()`),
  ),
  isNull(notificationTable.userId),
)

export const adminOverviewRouter = createTRPCRouter({
  counts: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/overview/counts",
          summary: "Badge counts for the admin sidebar",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        allocations: z.number(),
        apiKeys: z.number(),
        instances: z.number(),
        networks: z.number(),
        notifications: z.number(),
        orgs: z.number(),
        plans: z.number(),
        securityGroups: z.number(),
        sshKeys: z.number(),
        templates: z.number(),
        users: z.number(),
      }),
    )
    .query(async ({ ctx }) => {
      const [
        instances,
        allocations,
        orgs,
        users,
        notifications,
        plans,
        templates,
        networks,
        sshKeys,
        apiKeys,
        securityGroups,
      ] = await Promise.all([
        ctx.db.$count(instanceTable, isNull(instanceTable.deletedAt)),
        ctx.db.$count(ipAllocationTable),
        ctx.db.$count(organizationTable),
        ctx.db.$count(userTable),
        ctx.db.$count(notificationTable, activeNotification),
        ctx.db.$count(resourcePlanTable),
        ctx.db.$count(operatingSystemTable),
        ctx.db.$count(networkTable),
        ctx.db.$count(sshKeyTable),
        ctx.db.$count(apikeyTable),
        ctx.db.$count(securityGroupTable),
      ])

      return {
        allocations,
        apiKeys,
        instances,
        networks,
        notifications,
        orgs,
        plans,
        securityGroups,
        sshKeys,
        templates,
        users,
      }
    }),

  stats: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/overview/stats",
          summary: "Platform-wide numbers for the admin dashboard",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        attention: z.object({
          backupFailures: z.number(),
          failedInstances: z.number(),
          firewallFailures: z.number(),
          pendingDeletion: z.number(),
          securityGroupFailures: z.number(),
        }),
        backups: z.object({ enabled: z.number(), live: z.number() }),
        capacity: z.object({
          cores: z.number(),
          disk: z.number(),
          memory: z.number(),
        }),
        instancesByStatus: z.array(
          z.object({
            count: z.number(),
            status: z.enum(instanceStatusEnum.enumValues),
          }),
        ),
        recentFailures: z.array(selectActivitySchema),
        tenancy: z.object({
          admins: z.number(),
          banned: z.number(),
          orgs: z.number(),
          users: z.number(),
        }),
      }),
    )
    .query(async ({ ctx }) => {
      const live = isNull(instanceTable.deletedAt)

      const [
        byStatus,
        [capacity],
        backupEnabled,
        liveCount,
        backupFailures,
        firewallFailures,
        pendingDeletion,
        securityGroupFailures,
        users,
        admins,
        banned,
        orgs,
        recentFailures,
      ] = await Promise.all([
        ctx.db
          .select({ count: count(), status: instanceTable.status })
          .from(instanceTable)
          .where(ne(instanceTable.status, "deleted"))
          .groupBy(instanceTable.status),
        ctx.db
          .select({
            cores: sum(instanceTable.cores).mapWith(Number),
            disk: sum(instanceTable.disk).mapWith(Number),
            memory: sum(instanceTable.memory).mapWith(Number),
          })
          .from(instanceTable)
          .where(live),
        ctx.db.$count(
          instanceTable,
          and(live, eq(instanceTable.backupEnabled, true)),
        ),
        ctx.db.$count(instanceTable, live),
        ctx.db.$count(
          instanceTable,
          and(live, eq(instanceTable.backupLastStatus, "failed")),
        ),
        ctx.db.$count(
          instanceTable,
          and(live, eq(instanceTable.firewallSyncStatus, "failed")),
        ),
        ctx.db.$count(
          instanceTable,
          or(
            eq(instanceTable.status, "pending_deletion"),
            eq(instanceTable.status, "deleting"),
          ),
        ),
        ctx.db.$count(
          securityGroupTable,
          eq(securityGroupTable.syncStatus, "failed"),
        ),
        ctx.db.$count(userTable),
        ctx.db.$count(userTable, like(userTable.role, "%admin%")),
        ctx.db.$count(userTable, eq(userTable.banned, true)),
        ctx.db.$count(organizationTable),
        ctx.db
          .select()
          .from(activityTable)
          .where(like(activityTable.type, "%\\_failed"))
          .orderBy(desc(activityTable.timestamp))
          .limit(8),
      ])

      const failedInstances =
        byStatus.find((row) => row.status === "failed")?.count ?? 0

      return {
        attention: {
          backupFailures,
          failedInstances,
          firewallFailures,
          pendingDeletion,
          securityGroupFailures,
        },
        backups: { enabled: backupEnabled, live: liveCount },
        capacity: {
          cores: capacity?.cores ?? 0,
          disk: capacity?.disk ?? 0,
          memory: capacity?.memory ?? 0,
        },
        instancesByStatus: byStatus,
        recentFailures,
        tenancy: { admins, banned, orgs, users },
      }
    }),
})
