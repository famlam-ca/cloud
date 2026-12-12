import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { eq, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import { logActivity } from "@/modules/activity/services/activity"
import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import {
  getOrgSecurityGroupOrThrow,
  getOrgSecurityGroupRuleOrThrow,
} from "@/modules/security-groups/queries/security-group"
import { addSecurityGroupSyncJob } from "@/modules/security-groups/queues/security-group-sync-queue"
import type { SecurityGroup } from "@/modules/security-groups/schemas/security-group"
import {
  createSecurityGroupRuleSchema,
  selectSecurityGroupRuleSchema,
  updateSecurityGroupRuleSchema,
} from "@/modules/security-groups/schemas/security-group"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { securityGroupRuleTable, securityGroupTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"

const mutationOutput = z.object({
  id: z.string(),
  jobId: z.string(),
})

async function assertCanEdit(ctx: {
  organizationId: string
  session: { session: { userId: string } }
}) {
  await assertCan({
    organizationId: ctx.organizationId,
    permission: "securityGroup:update",
    userId: ctx.session.session.userId,
  })
}

/** The group's rules changed; the badge shows "Syncing…" until Proxmox has them. */
async function markPending(tx: Pick<DB, "update">, groupId: string) {
  await tx
    .update(securityGroupTable)
    .set({ syncStatus: "pending" })
    .where(eq(securityGroupTable.id, groupId))
}

/**
 * Queue the group's sync. Only the Proxmox group is rewritten; attached
 * instances jump into it by name and pick the change up from there.
 */
async function queueGroupSync(group: SecurityGroup) {
  const { jobId } = await addSecurityGroupSyncJob({
    organizationId: group.organizationId,
    pveName: group.pveName,
    securityGroupId: group.id,
  })

  if (!jobId) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Security group sync job could not be created",
    })
  }

  return jobId
}

export const securityGroupRuleRouter = createTRPCRouter({
  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/security-group-rule/create",
          summary: "Add a rule to a security group",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(createSecurityGroupRuleSchema)
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      await assertCanEdit(ctx)
      const group = await getOrgSecurityGroupOrThrow(
        input.securityGroupId,
        ctx.organizationId,
      )

      const id = randomUUID()

      await ctx.db.transaction(async (tx) => {
        await markPending(tx, group.id)

        let priority = input.priority
        if (priority === undefined) {
          const [row] = await tx
            .select({
              maxPriority: sql<number>`coalesce(max(${securityGroupRuleTable.priority}), 0)`,
            })
            .from(securityGroupRuleTable)
            .where(eq(securityGroupRuleTable.securityGroupId, group.id))
          priority = (row?.maxPriority ?? 0) + FIREWALL_RULE_PRIORITY_STEP
        }

        await tx.insert(securityGroupRuleTable).values({
          action: input.action,
          comment: input.comment ?? null,
          enabled: input.enabled ?? true,
          id,
          portRange: input.portRange ?? null,
          priority,
          protocol: input.protocol,
          securityGroupId: group.id,
          sourceCidr: input.sourceCidr ?? null,
          sourceType: input.sourceType,
        })
      })

      const jobId = await queueGroupSync(group)

      await logActivity(ctx.db, "security_group_rule_created", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: group.name },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return { id, jobId }
    }),

  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/security-group-rule/{id}",
          summary: "Remove a rule from a security group",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      await assertCanEdit(ctx)
      const { group, rule } = await getOrgSecurityGroupRuleOrThrow(
        input.id,
        ctx.organizationId,
      )

      await ctx.db.transaction(async (tx) => {
        await markPending(tx, group.id)
        await tx
          .delete(securityGroupRuleTable)
          .where(eq(securityGroupRuleTable.id, rule.id))
      })

      const jobId = await queueGroupSync(group)

      await logActivity(ctx.db, "security_group_rule_deleted", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: group.name },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return { id: rule.id, jobId }
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/security-group-rule/list",
          summary: "List a security group's rules in evaluation order",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ securityGroupId: z.string() }))
    .output(z.array(selectSecurityGroupRuleSchema))
    .query(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:read",
        userId: ctx.session.session.userId,
      })
      const group = await getOrgSecurityGroupOrThrow(
        input.securityGroupId,
        ctx.organizationId,
      )

      return ctx.db.query.securityGroupRuleTable.findMany({
        orderBy: (r, { asc }) => [asc(r.priority)],
        where: (r, { eq }) => eq(r.securityGroupId, group.id),
      })
    }),

  reorder: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/security-group-rule/reorder",
          summary: "Reorder a security group's rules",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(
      z.object({
        orderedRuleIds: z.array(z.string()).min(1),
        securityGroupId: z.string(),
      }),
    )
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      await assertCanEdit(ctx)
      const group = await getOrgSecurityGroupOrThrow(
        input.securityGroupId,
        ctx.organizationId,
      )

      const rules = await ctx.db.query.securityGroupRuleTable.findMany({
        columns: { id: true },
        where: (r, { eq }) => eq(r.securityGroupId, group.id),
      })
      const ruleIds = new Set(rules.map((r) => r.id))

      if (
        input.orderedRuleIds.length !== rules.length ||
        new Set(input.orderedRuleIds).size !== rules.length ||
        !input.orderedRuleIds.every((id) => ruleIds.has(id))
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Ordered rule IDs must match the full set of existing rule IDs",
        })
      }

      await ctx.db.transaction(async (tx) => {
        await markPending(tx, group.id)

        // Two passes so the unique (group, priority) index never sees a
        // duplicate: first to negative placeholders, then to final values.
        for (const [idx, id] of input.orderedRuleIds.entries()) {
          await tx
            .update(securityGroupRuleTable)
            .set({ priority: -(idx + 1) })
            .where(eq(securityGroupRuleTable.id, id))
        }
        for (const [idx, id] of input.orderedRuleIds.entries()) {
          await tx
            .update(securityGroupRuleTable)
            .set({ priority: (idx + 1) * FIREWALL_RULE_PRIORITY_STEP })
            .where(eq(securityGroupRuleTable.id, id))
        }
      })

      const jobId = await queueGroupSync(group)

      await logActivity(ctx.db, "security_group_rules_reordered", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: group.name, ruleIds: input.orderedRuleIds },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return { id: group.id, jobId }
    }),

  update: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/security-group-rule/{id}",
          summary: "Update a security group rule",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(updateSecurityGroupRuleSchema)
    .output(selectSecurityGroupRuleSchema)
    .mutation(async ({ ctx, input }) => {
      await assertCanEdit(ctx)
      const { group, rule } = await getOrgSecurityGroupRuleOrThrow(
        input.id,
        ctx.organizationId,
      )

      const sourceType = input.sourceType ?? rule.sourceType
      const sourceCidr =
        input.sourceCidr !== undefined ? input.sourceCidr : rule.sourceCidr

      const error = validateSourcePair(sourceType, sourceCidr)
      if (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error })
      }

      const { id, ...patch } = input

      const updated = await ctx.db.transaction(async (tx) => {
        await markPending(tx, group.id)
        const [row] = await tx
          .update(securityGroupRuleTable)
          .set(patch)
          .where(eq(securityGroupRuleTable.id, id))
          .returning()
        return row
      })

      if (!updated) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Rule not found" })
      }

      await queueGroupSync(group)

      await logActivity(ctx.db, "security_group_rule_updated", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { after: updated, before: rule, name: group.name },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return updated
    }),
})
