import { TRPCError } from "@trpc/server"
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm"
import * as z from "zod"

import { env } from "@/env"
import { logActivity } from "@/modules/activity/services/activity"
import { addFirewallSyncJob } from "@/modules/instances/queues/firewall-sync-queue"
import {
  createInstanceFirewallRuleSchema,
  firewallRuleFieldsSchema,
  updateInstanceFirewallRuleSchema,
} from "@/modules/instances/schemas/firewall-rule"
import type { ProxmoxDirectionalRuleInput } from "@/modules/instances/services/firewall"
import {
  INSTANCE_FIREWALL_POLICY,
  buildOperatorRules,
  buildPlatformRules,
} from "@/modules/instances/services/firewall"
import {
  createInstanceFirewallRule,
  deleteInstanceFirewallRule,
  reorderInstanceFirewallRules,
  updateInstanceFirewallRule,
} from "@/modules/instances/services/firewall-rule"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  firewallSyncStatusEnum,
  instanceFirewallRuleTable,
  instanceSecurityGroupTable,
  instanceStatusEnum,
  instanceTable,
  securityGroupRuleTable,
  securityGroupTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

import { adminActor, enqueueEach, notFound } from "../../helpers"

const syncStatusSchema = z.enum(firewallSyncStatusEnum.enumValues)

/** Failed first, then pending, so whatever needs a look leads the list. */
const SYNC_STATUS_ORDER = { failed: 0, pending: 1, synced: 2 } as const

const organizationRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

/** A rule of an instance or a security group, as the admin views show it. */
export const adminFirewallRuleSchema = firewallRuleFieldsSchema.extend({
  id: z.string(),
  priority: z.number(),
})

const adminInstanceFirewallRowSchema = z.object({
  firewallSyncedAt: z.date().nullable(),
  firewallSyncError: z.string().nullable(),
  firewallSyncStatus: syncStatusSchema,
  hostname: z.string(),
  id: z.string(),
  internetAccess: z.boolean(),
  ipAddress: z.string().nullable(),
  organization: organizationRefSchema,
  pveVmid: z.number(),
  /** The instance's own rules. */
  rules: z.object({ disabled: z.number(), total: z.number() }),
  /** Attached groups, in the order Proxmox evaluates them. */
  securityGroups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      syncStatus: syncStatusSchema,
    }),
  ),
  status: z.enum(instanceStatusEnum.enumValues),
})

/** A rule the platform adds to every instance. */
const platformRuleSchema = z.object({
  action: z.enum(["ACCEPT", "DROP"]),
  comment: z.string().nullable(),
  direction: z.enum(["in", "out"]),
  /** Source of an inbound rule, destination of an outbound one. */
  peer: z.string().nullable(),
  port: z.string().nullable(),
  protocol: z.enum(["icmp", "tcp", "udp"]).nullable(),
})

const adminInstanceFirewallSchema = z.object({
  instance: z.object({
    deletedAt: z.date().nullable(),
    firewallSyncedAt: z.date().nullable(),
    firewallSyncError: z.string().nullable(),
    firewallSyncStatus: syncStatusSchema,
    hostname: z.string(),
    id: z.string(),
    internetAccess: z.boolean(),
    ipAddress: z.string().nullable(),
    organization: organizationRefSchema,
    pveNode: z.string(),
    pveVmid: z.number(),
    status: z.enum(instanceStatusEnum.enumValues),
  }),
  /** Checked before everything else. */
  operatorRules: z.array(platformRuleSchema),
  /** Checked after the instance's rules and its security groups. */
  platformRules: z.array(platformRuleSchema),
  policy: z.object({
    in: z.enum(["ACCEPT", "DROP"]),
    out: z.enum(["ACCEPT", "DROP"]),
  }),
  rules: z.array(adminFirewallRuleSchema),
  securityGroups: z.array(
    z.object({
      attachedAt: z.date(),
      description: z.string().nullable(),
      id: z.string(),
      name: z.string(),
      pveName: z.string(),
      rules: z.array(adminFirewallRuleSchema),
      syncedAt: z.date().nullable(),
      syncError: z.string().nullable(),
      syncStatus: syncStatusSchema,
    }),
  ),
})

function primaryAddress(
  allocations: { ipAddress: string; isPrimary: boolean }[],
) {
  return (
    (allocations.find((a) => a.isPrimary) ?? allocations[0])?.ipAddress ?? null
  )
}

const ruleMutationOutput = z.object({ id: z.string(), jobId: z.string() })

/** An instance whose rules an admin may change: one that still has a VM. */
async function loadEditableInstance(db: DB, id: string) {
  const instance = await db.query.instanceTable.findFirst({
    columns: { deletedAt: true, id: true, organizationId: true },
    where: (i, { eq }) => eq(i.id, id),
  })
  if (!instance) notFound("Instance")
  if (instance.deletedAt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A deleted instance has no firewall to change",
    })
  }
  return { id: instance.id, organizationId: instance.organizationId }
}

async function loadEditableRule(db: DB, id: string) {
  const rule = await db.query.instanceFirewallRuleTable.findFirst({
    where: (r, { eq }) => eq(r.id, id),
  })
  if (!rule) notFound("Firewall rule")
  const instance = await loadEditableInstance(db, rule.instanceId)
  return { instance, rule }
}

function toPlatformRuleOutput(
  rule: ProxmoxDirectionalRuleInput,
): z.infer<typeof platformRuleSchema> {
  return {
    action: rule.action,
    comment: rule.comment ?? null,
    direction: rule.type,
    peer: (rule.type === "in" ? rule.source : rule.dest) ?? null,
    port: rule.dport ?? null,
    protocol: rule.proto ?? null,
  }
}

export const adminFirewallRouter = createTRPCRouter({
  createRule: adminProcedure
    .input(createInstanceFirewallRuleSchema)
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const { instanceId, priority, ...fields } = input
      const instance = await loadEditableInstance(ctx.db, instanceId)

      return createInstanceFirewallRule(ctx.db, {
        actor: adminActor(ctx),
        fields,
        instance,
        priority,
      })
    }),

  deleteRule: adminProcedure
    .input(z.object({ id: z.string() }))
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const { instance, rule } = await loadEditableRule(ctx.db, input.id)

      return deleteInstanceFirewallRule(ctx.db, {
        actor: adminActor(ctx),
        organizationId: instance.organizationId,
        rule,
      })
    }),

  get: adminProcedure
    .input(z.object({ id: z.string() }))
    .output(adminInstanceFirewallSchema)
    .query(async ({ ctx, input }) => {
      const instance = await ctx.db.query.instanceTable.findFirst({
        where: (i, { eq }) => eq(i.id, input.id),
        with: {
          ipAllocations: { columns: { ipAddress: true, isPrimary: true } },
          organization: { columns: { id: true, name: true, slug: true } },
        },
      })
      if (!instance) notFound("Instance")

      const [rules, groups] = await Promise.all([
        ctx.db.query.instanceFirewallRuleTable.findMany({
          orderBy: (r, { asc }) => asc(r.priority),
          where: (r, { eq }) => eq(r.instanceId, instance.id),
        }),
        // Same order as the firewall sync writes the group references.
        ctx.db
          .select({
            attachedAt: instanceSecurityGroupTable.createdAt,
            description: securityGroupTable.description,
            id: securityGroupTable.id,
            name: securityGroupTable.name,
            pveName: securityGroupTable.pveName,
            syncedAt: securityGroupTable.syncedAt,
            syncError: securityGroupTable.syncError,
            syncStatus: securityGroupTable.syncStatus,
          })
          .from(instanceSecurityGroupTable)
          .innerJoin(
            securityGroupTable,
            eq(
              securityGroupTable.id,
              instanceSecurityGroupTable.securityGroupId,
            ),
          )
          .where(eq(instanceSecurityGroupTable.instanceId, instance.id))
          .orderBy(
            asc(instanceSecurityGroupTable.createdAt),
            asc(instanceSecurityGroupTable.securityGroupId),
          ),
      ])

      const groupRules =
        groups.length === 0
          ? []
          : await ctx.db
              .select()
              .from(securityGroupRuleTable)
              .where(
                inArray(
                  securityGroupRuleTable.securityGroupId,
                  groups.map((g) => g.id),
                ),
              )
              .orderBy(asc(securityGroupRuleTable.priority))

      const platformRules = buildPlatformRules({
        internetAccess: instance.internetAccess,
        organizationId: instance.organizationId,
        subnetCidr: env.CLOUD_NETWORK_CIDR,
      })

      return {
        instance: {
          deletedAt: instance.deletedAt,
          firewallSyncedAt: instance.firewallSyncedAt,
          firewallSyncError: instance.firewallSyncError,
          firewallSyncStatus: instance.firewallSyncStatus,
          hostname: instance.hostname,
          id: instance.id,
          internetAccess: instance.internetAccess,
          ipAddress: primaryAddress(instance.ipAllocations),
          organization: instance.organization,
          pveNode: instance.pveNode,
          pveVmid: instance.pveVmid,
          status: instance.status,
        },
        operatorRules: buildOperatorRules(env.PLATFORM_ADMIN_CIDR).map(
          toPlatformRuleOutput,
        ),
        platformRules: platformRules.map(toPlatformRuleOutput),
        policy: INSTANCE_FIREWALL_POLICY,
        rules,
        securityGroups: groups.map((group) => ({
          ...group,
          rules: groupRules.filter((r) => r.securityGroupId === group.id),
        })),
      }
    }),

  list: adminProcedure
    .output(z.array(adminInstanceFirewallRowSchema))
    .query(async ({ ctx }) => {
      const [instances, ruleCounts, attachments] = await Promise.all([
        ctx.db.query.instanceTable.findMany({
          columns: {
            firewallSyncedAt: true,
            firewallSyncError: true,
            firewallSyncStatus: true,
            hostname: true,
            id: true,
            internetAccess: true,
            pveVmid: true,
            status: true,
          },
          limit: 2000,
          orderBy: (i, { asc }) => asc(i.hostname),
          where: (i, { isNull }) => isNull(i.deletedAt),
          with: {
            ipAllocations: { columns: { ipAddress: true, isPrimary: true } },
            organization: { columns: { id: true, name: true, slug: true } },
          },
        }),
        ctx.db
          .select({
            disabled:
              sql<number>`count(*) filter (where not ${instanceFirewallRuleTable.enabled})`.mapWith(
                Number,
              ),
            instanceId: instanceFirewallRuleTable.instanceId,
            total: count(),
          })
          .from(instanceFirewallRuleTable)
          .groupBy(instanceFirewallRuleTable.instanceId),
        ctx.db
          .select({
            id: securityGroupTable.id,
            instanceId: instanceSecurityGroupTable.instanceId,
            name: securityGroupTable.name,
            syncStatus: securityGroupTable.syncStatus,
          })
          .from(instanceSecurityGroupTable)
          .innerJoin(
            securityGroupTable,
            eq(
              securityGroupTable.id,
              instanceSecurityGroupTable.securityGroupId,
            ),
          )
          .orderBy(
            asc(instanceSecurityGroupTable.createdAt),
            asc(instanceSecurityGroupTable.securityGroupId),
          ),
      ])

      const countsByInstance = new Map(ruleCounts.map((r) => [r.instanceId, r]))
      const groupsByInstance = Map.groupBy(attachments, (a) => a.instanceId)

      return instances
        .map((instance) => {
          const counts = countsByInstance.get(instance.id)
          return {
            firewallSyncedAt: instance.firewallSyncedAt,
            firewallSyncError: instance.firewallSyncError,
            firewallSyncStatus: instance.firewallSyncStatus,
            hostname: instance.hostname,
            id: instance.id,
            internetAccess: instance.internetAccess,
            ipAddress: primaryAddress(instance.ipAllocations),
            organization: instance.organization,
            pveVmid: instance.pveVmid,
            rules: {
              disabled: counts?.disabled ?? 0,
              total: counts?.total ?? 0,
            },
            securityGroups: (groupsByInstance.get(instance.id) ?? []).map(
              (g) => ({ id: g.id, name: g.name, syncStatus: g.syncStatus }),
            ),
            status: instance.status,
          }
        })
        .toSorted(
          (a, b) =>
            SYNC_STATUS_ORDER[a.firewallSyncStatus] -
            SYNC_STATUS_ORDER[b.firewallSyncStatus],
        )
    }),

  reorderRules: adminProcedure
    .input(
      z.object({
        instanceId: z.string(),
        orderedRuleIds: z.array(z.string()).min(1),
      }),
    )
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const instance = await loadEditableInstance(ctx.db, input.instanceId)

      return reorderInstanceFirewallRules(ctx.db, {
        actor: adminActor(ctx),
        instance,
        orderedRuleIds: input.orderedRuleIds,
      })
    }),

  retryFailed: adminProcedure
    .output(z.object({ queued: z.number() }))
    .mutation(async ({ ctx }) => {
      const failed = await ctx.db
        .update(instanceTable)
        .set({ firewallSyncStatus: "pending" })
        .where(
          and(
            isNull(instanceTable.deletedAt),
            eq(instanceTable.firewallSyncStatus, "failed"),
          ),
        )
        .returning({
          id: instanceTable.id,
          organizationId: instanceTable.organizationId,
        })

      const { notQueued, queued } = await enqueueEach(failed, (instance) =>
        addFirewallSyncJob({ instanceId: instance.id }),
      )

      // Without a job nothing would ever settle them, so they stay failed.
      if (notQueued.length > 0) {
        await ctx.db
          .update(instanceTable)
          .set({ firewallSyncStatus: "failed" })
          .where(
            inArray(
              instanceTable.id,
              notQueued.map((i) => i.id),
            ),
          )
      }

      await Promise.all(
        queued.map((instance) =>
          logActivity(ctx.db, "firewall_sync_retry_requested", {
            ...adminActor(ctx),
            metadata: {},
            organizationId: instance.organizationId,
            referenceId: instance.id,
            referenceType: "instance",
          }),
        ),
      )

      if (notQueued.length > 0) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `${notQueued.length} of ${failed.length} firewall syncs could not be queued. Check that Redis is reachable.`,
        })
      }

      return { queued: queued.length }
    }),

  updateRule: adminProcedure
    .input(updateInstanceFirewallRuleSchema)
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const { instance, rule } = await loadEditableRule(ctx.db, input.id)
      const { id: _id, ...patch } = input

      const { jobId } = await updateInstanceFirewallRule(ctx.db, {
        actor: adminActor(ctx),
        organizationId: instance.organizationId,
        patch,
        rule,
      })

      return { id: rule.id, jobId }
    }),
})
