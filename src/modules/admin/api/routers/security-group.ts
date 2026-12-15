import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { eq, inArray } from "drizzle-orm"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import {
  listAttachedInstances,
  listSecurityGroupsAcrossOrganizations,
} from "@/modules/security-groups/queries/security-group"
import { addSecurityGroupSyncJob } from "@/modules/security-groups/queues/security-group-sync-queue"
import {
  createSecurityGroupRuleSchema,
  securityGroupSummarySchema,
  updateSecurityGroupRuleSchema,
} from "@/modules/security-groups/schemas/security-group"
import { deleteSecurityGroup } from "@/modules/security-groups/services/security-group"
import {
  createSecurityGroupRule,
  deleteSecurityGroupRule,
  reorderSecurityGroupRules,
  updateSecurityGroupRule,
} from "@/modules/security-groups/services/security-group-rule"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  instanceStatusEnum,
  securityGroupRuleTable,
  securityGroupTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

import { adminActor, enqueueEach, notFound } from "../../helpers"
import { adminFirewallRuleSchema } from "./firewall"

const organizationRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

const adminSecurityGroupRowSchema = securityGroupSummarySchema.extend({
  disabledRuleCount: z.number(),
  organization: organizationRefSchema,
  pveName: z.string(),
})

const adminSecurityGroupSchema = securityGroupSummarySchema
  .omit({ attachedCount: true, ruleCount: true })
  .extend({
    instances: z.array(
      z.object({
        attachedAt: z.date(),
        hostname: z.string(),
        id: z.string(),
        status: z.enum(instanceStatusEnum.enumValues),
      }),
    ),
    organization: organizationRefSchema,
    pveName: z.string(),
    rules: z.array(adminFirewallRuleSchema),
  })

/** Failed first, then pending, so whatever needs a look leads the list. */
const SYNC_STATUS_ORDER = { failed: 0, pending: 1, synced: 2 } as const

type SyncTarget = Pick<
  typeof securityGroupTable.$inferSelect,
  "id" | "name" | "organizationId" | "pveName"
>

function syncJob(group: SyncTarget) {
  return addSecurityGroupSyncJob({
    organizationId: group.organizationId,
    pveName: group.pveName,
    securityGroupId: group.id,
  })
}

const ruleMutationOutput = z.object({ id: z.string(), jobId: z.string() })

async function loadGroup(db: DB, id: string) {
  const group = await db.query.securityGroupTable.findFirst({
    where: (g, { eq }) => eq(g.id, id),
  })
  if (!group) notFound("Security group")
  return group
}

async function loadRule(db: DB, id: string) {
  const [row] = await db
    .select({ group: securityGroupTable, rule: securityGroupRuleTable })
    .from(securityGroupRuleTable)
    .innerJoin(
      securityGroupTable,
      eq(securityGroupTable.id, securityGroupRuleTable.securityGroupId),
    )
    .where(eq(securityGroupRuleTable.id, id))
  if (!row) notFound("Rule")
  return row
}

export const adminSecurityGroupRouter = createTRPCRouter({
  createRule: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/security-group/rule/create",
          summary: "Add a rule to any security group",
          tags: ["Admin"],
        }),
      ),
    )
    .input(createSecurityGroupRuleSchema)
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const { priority, securityGroupId, ...fields } = input
      const group = await loadGroup(ctx.db, securityGroupId)

      return createSecurityGroupRule(ctx.db, {
        actor: adminActor(ctx),
        fields,
        group,
        priority,
      })
    }),

  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/security-group/{id}",
          summary:
            "Delete any security group that is not attached to a live instance",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const group = await loadGroup(ctx.db, input.id)

      return deleteSecurityGroup(ctx.db, { actor: adminActor(ctx), group })
    }),

  deleteRule: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/security-group/rule/{id}",
          summary: "Remove a rule from any security group",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const { group, rule } = await loadRule(ctx.db, input.id)

      return deleteSecurityGroupRule(ctx.db, {
        actor: adminActor(ctx),
        group,
        rule,
      })
    }),

  get: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/security-group/{id}",
          summary:
            "Get any security group with its rules and the instances it is attached to",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(adminSecurityGroupSchema)
    .query(async ({ ctx, input }) => {
      const group = await ctx.db.query.securityGroupTable.findFirst({
        where: (g, { eq }) => eq(g.id, input.id),
        with: {
          organization: { columns: { id: true, name: true, slug: true } },
          rules: { orderBy: (r, { asc }) => asc(r.priority) },
        },
      })
      if (!group) notFound("Security group")

      const instances = await listAttachedInstances(ctx.db, group.id)

      return { ...group, instances }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/security-group/list",
          summary: "List security groups across every organization",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(adminSecurityGroupRowSchema))
    .query(async () => {
      const groups = await listSecurityGroupsAcrossOrganizations()

      return groups.toSorted(
        (a, b) =>
          SYNC_STATUS_ORDER[a.syncStatus] - SYNC_STATUS_ORDER[b.syncStatus],
      )
    }),

  reorderRules: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/security-group/rule/reorder",
          summary: "Reorder any security group's rules",
          tags: ["Admin"],
        }),
      ),
    )
    .input(
      z.object({
        orderedRuleIds: z.array(z.string()).min(1),
        securityGroupId: z.string(),
      }),
    )
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const group = await loadGroup(ctx.db, input.securityGroupId)

      return reorderSecurityGroupRules(ctx.db, {
        actor: adminActor(ctx),
        group,
        orderedRuleIds: input.orderedRuleIds,
      })
    }),

  retryFailed: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/security-group/retry-failed",
          summary:
            "Queue a sync for every security group whose last sync failed",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.object({ queued: z.number() }))
    .mutation(async ({ ctx }) => {
      const failed = await ctx.db
        .update(securityGroupTable)
        .set({ syncStatus: "pending" })
        .where(eq(securityGroupTable.syncStatus, "failed"))
        .returning({
          id: securityGroupTable.id,
          name: securityGroupTable.name,
          organizationId: securityGroupTable.organizationId,
          pveName: securityGroupTable.pveName,
        })

      const { notQueued, queued } = await enqueueEach(failed, syncJob)

      // Without a job nothing would ever settle them, so they stay failed.
      if (notQueued.length > 0) {
        await ctx.db
          .update(securityGroupTable)
          .set({ syncStatus: "failed" })
          .where(
            inArray(
              securityGroupTable.id,
              notQueued.map((g) => g.id),
            ),
          )
      }

      await Promise.all(
        queued.map((group) =>
          logActivity(ctx.db, "security_group_sync_retry_requested", {
            ...adminActor(ctx),
            metadata: { name: group.name },
            organizationId: group.organizationId,
            referenceId: group.id,
            referenceType: "security_group",
          }),
        ),
      )

      if (notQueued.length > 0) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `${notQueued.length} of ${failed.length} security group syncs could not be queued. Check that Redis is reachable.`,
        })
      }

      return { queued: queued.length }
    }),

  retrySync: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/security-group/{id}/retry-sync",
          summary: "Push a security group's rules to Proxmox again",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const group = await loadGroup(ctx.db, input.id)

      await ctx.db
        .update(securityGroupTable)
        .set({ syncStatus: "pending" })
        .where(eq(securityGroupTable.id, group.id))

      const { jobId } = await syncJob(group).catch(() => ({ jobId: null }))
      if (!jobId) {
        // No job would ever settle it, so it goes back to where it was.
        await ctx.db
          .update(securityGroupTable)
          .set({ syncStatus: group.syncStatus })
          .where(eq(securityGroupTable.id, group.id))
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Security group sync job could not be created",
        })
      }

      await logActivity(ctx.db, "security_group_sync_retry_requested", {
        ...adminActor(ctx),
        metadata: { name: group.name },
        organizationId: group.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return { jobId }
    }),

  updateRule: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/admin/security-group/rule/{id}",
          summary: "Update a rule of any security group",
          tags: ["Admin"],
        }),
      ),
    )
    .input(updateSecurityGroupRuleSchema)
    .output(ruleMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const { group, rule } = await loadRule(ctx.db, input.id)
      const { id: _id, ...patch } = input

      const { jobId } = await updateSecurityGroupRule(ctx.db, {
        actor: adminActor(ctx),
        group,
        patch,
        rule,
      })

      return { id: rule.id, jobId }
    }),
})
