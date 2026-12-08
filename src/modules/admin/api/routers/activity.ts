import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import type { SQL } from "drizzle-orm"
import { and, desc, eq, isNull, like, lt, or } from "drizzle-orm"
import * as z from "zod"

import {
  activityRegistry,
  selectActivitySchema,
} from "@/modules/activity/schemas/activity"
import { notFound } from "@/modules/admin/helpers"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  activityActorEnum,
  activityReferenceTypeEnum,
  activityTable,
  organization,
} from "@/server/db/schema"

const activityTypeSchema = z.enum(
  Object.keys(activityRegistry) as [
    keyof typeof activityRegistry,
    ...(keyof typeof activityRegistry)[],
  ],
)

const cursorSchema = z.object({
  id: z.uuid(),
  timestamp: z.date(),
})

const adminActivitySchema = selectActivitySchema.extend({
  organization: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .nullable(),
})

export const adminActivityRouter = createTRPCRouter({
  get: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/activity/{id}",
          summary: "Get any activity item",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.uuid() }))
    .output(adminActivitySchema)
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select({
          activity: activityTable,
          orgId: organization.id,
          orgName: organization.name,
        })
        .from(activityTable)
        .leftJoin(
          organization,
          eq(organization.id, activityTable.organizationId),
        )
        .where(eq(activityTable.id, input.id))

      if (!row) notFound("Activity")

      return {
        ...row.activity,
        organization: row.orgId
          ? { id: row.orgId, name: row.orgName ?? "" }
          : null,
      }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/activity/list",
          summary: "Platform-wide activity, newest first",
          tags: ["Admin"],
        }),
      ),
    )
    .input(
      z.object({
        actorId: z.string().optional(),
        actorType: z.enum(activityActorEnum.enumValues).optional(),
        cursor: cursorSchema.nullish(),
        failuresOnly: z.boolean().optional(),
        limit: z.int().positive().max(100),
        organizationId: z.string().optional(),
        referenceId: z.string().optional(),
        referenceType: z.enum(activityReferenceTypeEnum.enumValues).optional(),
        type: activityTypeSchema.optional(),
      }),
    )
    .output(
      z.object({
        items: z.array(adminActivitySchema),
        nextCursor: cursorSchema.nullish(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const conditions: (SQL | undefined)[] = []

      if (input.cursor) {
        conditions.push(
          or(
            lt(activityTable.timestamp, input.cursor.timestamp),
            and(
              eq(activityTable.timestamp, input.cursor.timestamp),
              lt(activityTable.id, input.cursor.id),
            ),
          ),
        )
      }
      if (input.organizationId === "platform") {
        conditions.push(isNull(activityTable.organizationId))
      } else if (input.organizationId) {
        conditions.push(eq(activityTable.organizationId, input.organizationId))
      }
      if (input.type) conditions.push(eq(activityTable.type, input.type))
      if (input.failuresOnly) {
        conditions.push(like(activityTable.type, "%\\_failed"))
      }
      if (input.actorType) {
        conditions.push(eq(activityTable.actorType, input.actorType))
      }
      if (input.actorId)
        conditions.push(eq(activityTable.actorId, input.actorId))
      if (input.referenceType) {
        conditions.push(eq(activityTable.referenceType, input.referenceType))
      }
      if (input.referenceId) {
        conditions.push(eq(activityTable.referenceId, input.referenceId))
      }

      const rows = await ctx.db
        .select({
          activity: activityTable,
          orgId: organization.id,
          orgName: organization.name,
        })
        .from(activityTable)
        .leftJoin(
          organization,
          eq(organization.id, activityTable.organizationId),
        )
        .where(and(...conditions))
        .orderBy(desc(activityTable.timestamp), desc(activityTable.id))
        .limit(input.limit + 1)

      const hasMore = rows.length > input.limit
      const items = (hasMore ? rows.slice(0, -1) : rows).map((row) => ({
        ...row.activity,
        organization: row.orgId
          ? { id: row.orgId, name: row.orgName ?? "" }
          : null,
      }))
      const last = items[items.length - 1]

      return {
        items,
        nextCursor:
          hasMore && last ? { id: last.id, timestamp: last.timestamp } : null,
      }
    }),
})
