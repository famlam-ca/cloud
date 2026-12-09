import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, desc, eq, sql } from "drizzle-orm"
import * as z from "zod"

import {
  activityCategorySchema,
  activityRegistry,
  selectActivitySchema,
} from "@/modules/activity/schemas/activity"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { activityTable } from "@/server/db/schema"
import { assertCan } from "@/server/permissions/guard"
import { can } from "@/server/permissions/resolve"

const activityListInput = z.object({
  cursor: z
    .object({
      id: z.uuid(),
      timestamp: z.date(),
    })
    .nullish(),
  limit: z.int().positive().max(100),
  type: z
    .enum(
      Object.keys(activityRegistry) as [
        keyof typeof activityRegistry,
        ...(keyof typeof activityRegistry)[],
      ],
    )
    .optional(),
})

export const activityRouter = createTRPCRouter({
  get: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/activity/{id}",
          summary: "Get a single activity item by ID",
          tags: ["Activity"],
        }),
      ),
    )
    .input(z.object({ id: z.uuid() }))
    .output(selectActivitySchema)
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.session.userId

      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "activity:read",
        userId,
      })

      // Without audit access you only see what you did yourself; anything else
      // looks like it does not exist.
      const canAudit = can(access, "audit:read")

      const activity = await ctx.db.query.activityTable.findFirst({
        where: (activity, { eq }) =>
          and(
            eq(activity.id, input.id),
            eq(activity.organizationId, ctx.organizationId),
            canAudit ? undefined : eq(activity.actorId, userId),
          ),
      })

      if (!activity) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Activity with ID ${input.id} not found`,
        })
      }

      return activity
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/activity/list",
          summary: "List activity for the active organization",
          tags: ["Activity"],
        }),
      ),
    )
    .input(
      z.discriminatedUnion("scope", [
        activityListInput.extend({
          scope: z.literal("organization"),
        }),
        activityListInput.extend({
          instanceId: z.string().optional(),
          scope: z.literal("instance"),
        }),
      ]),
    )
    .output(
      z.object({
        items: z.array(selectActivitySchema),
        nextCursor: z
          .object({
            id: z.uuid(),
            timestamp: z.date(),
          })
          .nullish(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.session.userId

      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "activity:read",
        userId,
      })

      if (input.scope === "instance" && input.instanceId) {
        await assertCan({
          instanceId: input.instanceId,
          organizationId: ctx.organizationId,
          permission: "instance:read",
          userId,
        })
      }

      const referenceId =
        input.scope === "instance" ? input.instanceId : undefined
      const referenceType = input.scope === "instance" ? "instance" : undefined

      const conditions = [eq(activityTable.organizationId, ctx.organizationId)]

      if (!can(access, "audit:read")) {
        conditions.push(eq(activityTable.actorId, userId))
      }

      if (input.cursor) {
        const cursorTimestamp = ctx.db
          .select({ timestamp: activityTable.timestamp })
          .from(activityTable)
          .where(eq(activityTable.id, input.cursor.id))
        conditions.push(
          sql`(${activityTable.timestamp}, ${activityTable.id}) < (coalesce((${cursorTimestamp}), ${sql.param(input.cursor.timestamp, activityTable.timestamp)}), ${sql.param(input.cursor.id, activityTable.id)})`,
        )
      }
      if (referenceId)
        conditions.push(eq(activityTable.referenceId, referenceId))
      if (referenceType)
        conditions.push(eq(activityTable.referenceType, referenceType))
      if (input.type) conditions.push(eq(activityTable.type, input.type))

      const activity = await ctx.db
        .select()
        .from(activityTable)
        .where(and(...conditions))
        .orderBy(desc(activityTable.timestamp), desc(activityTable.id))
        .limit(input.limit + 1)

      const hasMore = activity.length > input.limit
      const items = hasMore ? activity.slice(0, -1) : activity
      const lastItem = items[items.length - 1]
      const nextCursor = hasMore
        ? { id: lastItem.id, timestamp: lastItem.timestamp }
        : null

      return {
        items,
        nextCursor,
      }
    }),

  listPage: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/activity/page",
          summary:
            "List one page of the active organization's activity log, with the total count",
          tags: ["Activity"],
        }),
      ),
    )
    .input(
      z.object({
        category: activityCategorySchema.optional(),
        onlyMine: z.boolean().optional(),
        page: z.int().positive(),
        pageSize: z.int().positive().max(100),
      }),
    )
    .output(
      z.object({
        items: z.array(selectActivitySchema),
        page: z.int(),
        pageCount: z.int(),
        total: z.int(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.session.userId

      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "activity:read",
        userId,
      })

      const where = and(
        eq(activityTable.organizationId, ctx.organizationId),
        input.onlyMine || !can(access, "audit:read")
          ? eq(activityTable.actorId, userId)
          : undefined,
        input.category
          ? eq(activityTable.referenceType, input.category)
          : undefined,
      )

      const total = await ctx.db.$count(activityTable, where)
      const pageCount = Math.max(1, Math.ceil(total / input.pageSize))
      const page = Math.min(input.page, pageCount)

      const items = await ctx.db
        .select()
        .from(activityTable)
        .where(where)
        .orderBy(desc(activityTable.timestamp), desc(activityTable.id))
        .limit(input.pageSize)
        .offset((page - 1) * input.pageSize)

      return { items, page, pageCount, total }
    }),
})
