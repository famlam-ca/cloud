import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { and, count, desc, eq, isNull, like, ne, or, sum } from "drizzle-orm"
import * as z from "zod"

import { selectActivitySchema } from "@/modules/activity/schemas/activity"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  activityTable,
  instanceStatusEnum,
  instanceTable,
  organization as organizationTable,
  securityGroupTable,
  user as userTable,
} from "@/server/db/schema"

export const adminOverviewRouter = createTRPCRouter({
  attention: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/overview/attention",
          summary: "Failures the admin sidebar flags",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        failedInstances: z.number(),
        firewallFailures: z.number(),
      }),
    )
    .query(async ({ ctx }) => {
      const [failedInstances, instanceFirewalls, securityGroups] =
        await Promise.all([
          ctx.db.$count(instanceTable, eq(instanceTable.status, "failed")),
          ctx.db.$count(
            instanceTable,
            and(
              isNull(instanceTable.deletedAt),
              eq(instanceTable.firewallSyncStatus, "failed"),
            ),
          ),
          ctx.db.$count(
            securityGroupTable,
            eq(securityGroupTable.syncStatus, "failed"),
          ),
        ])

      return {
        failedInstances,
        firewallFailures: instanceFirewalls + securityGroups,
      }
    }),

  counts: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/overview/counts",
          summary: "Live instance and security group totals",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        instances: z.number(),
        securityGroups: z.number(),
      }),
    )
    .query(async ({ ctx }) => {
      const [instances, securityGroups] = await Promise.all([
        ctx.db.$count(instanceTable, isNull(instanceTable.deletedAt)),
        ctx.db.$count(securityGroupTable),
      ])

      return { instances, securityGroups }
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
