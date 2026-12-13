import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import * as z from "zod"

import type { UserActivityActor } from "@/modules/activity/services/activity"
import {
  getOrgSecurityGroupOrThrow,
  getOrgSecurityGroupRuleOrThrow,
} from "@/modules/security-groups/queries/security-group"
import {
  createSecurityGroupRuleSchema,
  selectSecurityGroupRuleSchema,
  updateSecurityGroupRuleSchema,
} from "@/modules/security-groups/schemas/security-group"
import {
  createSecurityGroupRule,
  deleteSecurityGroupRule,
  reorderSecurityGroupRules,
  updateSecurityGroupRule,
} from "@/modules/security-groups/services/security-group-rule"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { assertCan } from "@/server/permissions/guard"

const mutationOutput = z.object({
  id: z.string(),
  jobId: z.string(),
})

type MemberContext = {
  organizationId: string
  session: {
    session: { userId: string }
    user: UserActivityActor["actorSnapshot"]
  }
}

async function assertCanEdit(ctx: MemberContext) {
  await assertCan({
    organizationId: ctx.organizationId,
    permission: "securityGroup:update",
    userId: ctx.session.session.userId,
  })
}

function memberActor(ctx: MemberContext): UserActivityActor {
  return {
    actorId: ctx.session.session.userId,
    actorSnapshot: ctx.session.user,
    actorType: "user",
    channel: "api",
  }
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

      const { priority, securityGroupId: _groupId, ...fields } = input
      return createSecurityGroupRule(ctx.db, {
        actor: memberActor(ctx),
        fields,
        group,
        priority,
      })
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

      return deleteSecurityGroupRule(ctx.db, {
        actor: memberActor(ctx),
        group,
        rule,
      })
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

      return reorderSecurityGroupRules(ctx.db, {
        actor: memberActor(ctx),
        group,
        orderedRuleIds: input.orderedRuleIds,
      })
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

      const { id: _id, ...patch } = input
      const { rule: updated } = await updateSecurityGroupRule(ctx.db, {
        actor: memberActor(ctx),
        group,
        patch,
        rule,
      })

      return updated
    }),
})
