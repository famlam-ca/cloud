import { TRPCError } from "@trpc/server"
import { count, eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import {
  operatingSystemCategoryInputSchema,
  selectOperatingSystemCategorySchema,
} from "@/modules/catalog/schemas/operating-system"
import { assertCatalogIconExists } from "@/modules/catalog/services/image"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  operatingSystemCategoryTable,
  operatingSystemFamilyTable,
} from "@/server/db/schema"
import { isUniqueConstraintError } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"

function uniqueConflict(error: unknown): never {
  if (isUniqueConstraintError(error, "operating_system_category_name_unique")) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A category with this name already exists",
    })
  }
  if (isUniqueConstraintError(error, "operating_system_category_slug_unique")) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A category with this slug already exists",
    })
  }
  throw error
}

export const adminOsCategoryRouter = createTRPCRouter({
  create: adminProcedure
    .input(operatingSystemCategoryInputSchema)
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertCatalogIconExists(ctx.db, input.icon)

      const [category] = await ctx.db
        .insert(operatingSystemCategoryTable)
        .values({ ...input, id: randomUUID() })
        .returning()
        .catch(uniqueConflict)

      await logActivity(ctx.db, "os_category_created", {
        ...adminActor(ctx),
        metadata: { name: category.name },
        referenceId: category.id,
        referenceType: "platform",
      })

      return { id: category.id }
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const used = await ctx.db.$count(
        operatingSystemFamilyTable,
        eq(operatingSystemFamilyTable.categoryId, input.id),
      )
      if (used > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Families still belong to this category",
        })
      }

      const [category] = await ctx.db
        .delete(operatingSystemCategoryTable)
        .where(eq(operatingSystemCategoryTable.id, input.id))
        .returning()
      if (!category) notFound("Category")

      await logActivity(ctx.db, "os_category_deleted", {
        ...adminActor(ctx),
        metadata: { name: category.name },
        referenceId: category.id,
        referenceType: "platform",
      })

      return { id: category.id }
    }),

  list: adminProcedure
    .output(
      z.array(
        selectOperatingSystemCategorySchema.extend({ familyCount: z.number() }),
      ),
    )
    .query(async ({ ctx }) => {
      const [categories, usage] = await Promise.all([
        ctx.db.query.operatingSystemCategoryTable.findMany({
          orderBy: (c, { asc }) => asc(c.name),
        }),
        ctx.db
          .select({ count: count(), id: operatingSystemFamilyTable.categoryId })
          .from(operatingSystemFamilyTable)
          .groupBy(operatingSystemFamilyTable.categoryId),
      ])

      return categories.map((category) => ({
        ...category,
        familyCount: usage.find((u) => u.id === category.id)?.count ?? 0,
      }))
    }),

  update: adminProcedure
    .input(
      operatingSystemCategoryInputSchema.partial().extend({ id: z.string() }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...values } = input
      await assertCatalogIconExists(ctx.db, values.icon)

      const [category] = await ctx.db
        .update(operatingSystemCategoryTable)
        .set(values)
        .where(eq(operatingSystemCategoryTable.id, id))
        .returning()
        .catch(uniqueConflict)
      if (!category) notFound("Category")

      await logActivity(ctx.db, "os_category_updated", {
        ...adminActor(ctx),
        metadata: { name: category.name },
        referenceId: category.id,
        referenceType: "platform",
      })

      return { id: category.id }
    }),
})
