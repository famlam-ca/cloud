import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { count, eq, isNull } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { selectResourcePlanSchema } from "@/modules/catalog/schemas/resource-plan"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  instanceTable,
  resourcePlanStatusEnum,
  resourcePlanTable,
} from "@/server/db/schema"
import { isUniqueConstraintError } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"

// Same bounds as an instance accepts, so every plan can actually be used.
export const resourcePlanInputSchema = z.object({
  cores: z.int().min(1).max(64),
  description: z.string().trim().min(1).max(200),
  disk: z.int().min(1).max(1024),
  memory: z
    .int()
    .min(512)
    .max(1024 * 64),
  name: z.string().trim().min(1).max(40),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, digits and dashes"),
  status: z.enum(resourcePlanStatusEnum.enumValues),
})

const planRowSchema = selectResourcePlanSchema.extend({
  instanceCount: z.number(),
  totalInstanceCount: z.number(),
})

function slugConflict(error: unknown): never {
  if (isUniqueConstraintError(error, "resource_plan_slug_unique")) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A plan with this slug already exists",
    })
  }
  throw error
}

export const adminPlanRouter = createTRPCRouter({
  create: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/plan",
          summary: "Create a resource plan",
          tags: ["Admin"],
        }),
      ),
    )
    .input(resourcePlanInputSchema)
    .output(selectResourcePlanSchema)
    .mutation(async ({ ctx, input }) => {
      const [plan] = await ctx.db
        .insert(resourcePlanTable)
        .values({ ...input, id: randomUUID() })
        .returning()
        .catch(slugConflict)

      await logActivity(ctx.db, "resource_plan_created", {
        ...adminActor(ctx),
        metadata: { name: plan.name },
        referenceId: plan.id,
        referenceType: "platform",
      })

      return plan
    }),

  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/plan/{id}",
          summary: "Delete a resource plan that no instance has used",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Soft-deleted instances still reference their plan (on delete restrict),
      // so any use at all blocks the delete. Deprecate the plan instead.
      const used = await ctx.db.$count(
        instanceTable,
        eq(instanceTable.resourcePlanId, input.id),
      )
      if (used > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Instances have used this plan. Mark it deprecated or inactive instead.",
        })
      }

      const [plan] = await ctx.db
        .delete(resourcePlanTable)
        .where(eq(resourcePlanTable.id, input.id))
        .returning()
      if (!plan) notFound("Resource plan")

      await logActivity(ctx.db, "resource_plan_deleted", {
        ...adminActor(ctx),
        metadata: { name: plan.name },
        referenceId: plan.id,
        referenceType: "platform",
      })

      return { id: plan.id }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/plan/list",
          summary: "List resource plans with usage",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(planRowSchema))
    .query(async ({ ctx }) => {
      const [plans, usage, liveUsage] = await Promise.all([
        ctx.db.query.resourcePlanTable.findMany({
          orderBy: (p, { asc }) => [asc(p.cores), asc(p.memory)],
        }),
        ctx.db
          .select({ planId: instanceTable.resourcePlanId, total: count() })
          .from(instanceTable)
          .groupBy(instanceTable.resourcePlanId),
        ctx.db
          .select({ live: count(), planId: instanceTable.resourcePlanId })
          .from(instanceTable)
          .where(isNull(instanceTable.deletedAt))
          .groupBy(instanceTable.resourcePlanId),
      ])

      return plans.map((plan) => ({
        ...plan,
        instanceCount: liveUsage.find((u) => u.planId === plan.id)?.live ?? 0,
        totalInstanceCount: usage.find((u) => u.planId === plan.id)?.total ?? 0,
      }))
    }),

  update: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/admin/plan/{id}",
          summary: "Update a resource plan",
          tags: ["Admin"],
        }),
      ),
    )
    .input(resourcePlanInputSchema.partial().extend({ id: z.string() }))
    .output(selectResourcePlanSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...values } = input

      // Existing instances keep the size they were created with; only new
      // instances pick up changed cores/memory/disk.
      const [plan] = await ctx.db
        .update(resourcePlanTable)
        .set(values)
        .where(eq(resourcePlanTable.id, id))
        .returning()
        .catch(slugConflict)
      if (!plan) notFound("Resource plan")

      await logActivity(ctx.db, "resource_plan_updated", {
        ...adminActor(ctx),
        metadata: { name: plan.name },
        referenceId: plan.id,
        referenceType: "platform",
      })

      return plan
    }),
})
