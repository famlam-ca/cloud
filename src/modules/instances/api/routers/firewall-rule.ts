import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { eq } from "drizzle-orm"
import * as z from "zod"

import type { UserActivityActor } from "@/modules/activity/services/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { getOrgFirewallRuleOrThrow } from "@/modules/instances/queries/firewall"
import { addFirewallSyncJob } from "@/modules/instances/queues/firewall-sync-queue"
import {
  createInstanceFirewallRuleSchema,
  selectInstanceFirewallRuleSchema,
  updateInstanceFirewallRuleSchema,
} from "@/modules/instances/schemas/firewall-rule"
import {
  createInstanceFirewallRule,
  deleteInstanceFirewallRule,
  reorderInstanceFirewallRules,
  updateInstanceFirewallRule,
} from "@/modules/instances/services/firewall-rule"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { instanceTable } from "@/server/db/schema"
import { assertCan } from "@/server/permissions/guard"

const mutationOutput = z.object({
  id: z.uuid(),
  jobId: z.string(),
  message: z.string(),
})

function memberActor(ctx: {
  session: {
    session: { userId: string }
    user: UserActivityActor["actorSnapshot"]
  }
}): UserActivityActor {
  return {
    actorId: ctx.session.session.userId,
    actorSnapshot: ctx.session.user,
    actorType: "user",
    channel: "api",
  }
}

export const firewallRuleRouter = createTRPCRouter({
  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/firewall-rule/create",
          summary: "Create a new firewall rule",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(createInstanceFirewallRuleSchema)
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "firewall:write",
        userId: ctx.session.session.userId,
      })

      const { instanceId, priority, ...fields } = input
      const { id, jobId } = await createInstanceFirewallRule(ctx.db, {
        actor: memberActor(ctx),
        fields,
        instance: { id: instanceId, organizationId: ctx.organizationId },
        priority,
      })

      return { id, jobId, message: "Firewall rule created successfully" }
    }),

  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/firewall-rule/{id}",
          summary: "Delete a firewall rule by ID",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      const rule = await getOrgFirewallRuleOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "firewall:write",
      )

      const { id, jobId } = await deleteInstanceFirewallRule(ctx.db, {
        actor: memberActor(ctx),
        organizationId: ctx.organizationId,
        rule,
      })

      return { id, jobId, message: "Firewall rule deleted successfully" }
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/firewall-rule/list",
          summary: "List firewall rules for a given instance",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string() }))
    .output(z.array(selectInstanceFirewallRuleSchema))
    .query(async ({ ctx, input }) => {
      await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "firewall:read",
        userId: ctx.session.session.userId,
      })

      return ctx.db.query.instanceFirewallRuleTable.findMany({
        orderBy: (r, { asc }) => [asc(r.priority)],
        where: (r, { eq }) => eq(r.instanceId, input.instanceId),
      })
    }),

  reorder: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/firewall-rule/reorder",
          summary: "Reorder firewall rules for a given instance",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(
      z.object({
        instanceId: z.string(),
        orderedRuleIds: z.array(z.string()).min(1),
      }),
    )
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "firewall:write",
        userId: ctx.session.session.userId,
      })

      const { id, jobId } = await reorderInstanceFirewallRules(ctx.db, {
        actor: memberActor(ctx),
        instance: { id: input.instanceId, organizationId: ctx.organizationId },
        orderedRuleIds: input.orderedRuleIds,
      })

      return { id, jobId, message: "Firewall rules reordered successfully" }
    }),

  retrySync: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/firewall-rule/retry-sync",
          summary: "Retry syncing firewall rules for a given instance",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string() }))
    .output(mutationOutput)
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "firewall:write",
        userId: ctx.session.session.userId,
      })

      await ctx.db
        .update(instanceTable)
        .set({ firewallSyncStatus: "pending" })
        .where(eq(instanceTable.id, input.instanceId))

      const { jobId } = await addFirewallSyncJob({
        instanceId: input.instanceId,
      })

      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Retry firewall sync job could not be created",
        })
      }

      await logActivity(ctx.db, "firewall_sync_retry_requested", {
        ...memberActor(ctx),
        metadata: {},
        organizationId: ctx.organizationId,
        referenceId: input.instanceId,
        referenceType: "instance",
      })

      return {
        id: input.instanceId,
        jobId,
        message: "Firewall sync retried successfully",
      }
    }),

  update: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/firewall-rule/{id}",
          summary: "Update a firewall rule by ID",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(updateInstanceFirewallRuleSchema)
    .output(selectInstanceFirewallRuleSchema)
    .mutation(async ({ ctx, input }) => {
      const existing = await getOrgFirewallRuleOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "firewall:write",
      )

      const { id: _id, ...patch } = input
      const { rule } = await updateInstanceFirewallRule(ctx.db, {
        actor: memberActor(ctx),
        organizationId: ctx.organizationId,
        patch,
        rule: existing,
      })

      return rule
    }),
})
