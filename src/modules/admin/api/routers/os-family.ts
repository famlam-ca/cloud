import { TRPCError } from "@trpc/server"
import { count, eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import {
  operatingSystemFamilyInputSchema,
  selectOperatingSystemFamilySchema,
} from "@/modules/catalog/schemas/operating-system"
import { assertCatalogIconExists } from "@/modules/catalog/services/image"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  operatingSystemCategoryTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { isUniqueConstraintError } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"

function uniqueConflict(error: unknown): never {
  if (isUniqueConstraintError(error, "operating_system_family_slug_unique")) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A family with this slug already exists",
    })
  }
  throw error
}

async function assertCategoryExists(db: DB, categoryId: string | undefined) {
  if (categoryId === undefined) return
  const [category] = await db
    .select({ id: operatingSystemCategoryTable.id })
    .from(operatingSystemCategoryTable)
    .where(eq(operatingSystemCategoryTable.id, categoryId))
  if (!category) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That category doesn't exist",
    })
  }
}

export const adminOsFamilyRouter = createTRPCRouter({
  create: adminProcedure
    .input(operatingSystemFamilyInputSchema)
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertCategoryExists(ctx.db, input.categoryId)
      await assertCatalogIconExists(ctx.db, input.icon)

      const [family] = await ctx.db
        .insert(operatingSystemFamilyTable)
        .values({ ...input, id: randomUUID() })
        .returning()
        .catch(uniqueConflict)

      await logActivity(ctx.db, "os_family_created", {
        ...adminActor(ctx),
        metadata: { name: family.name },
        referenceId: family.id,
        referenceType: "platform",
      })

      return { id: family.id }
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const used = await ctx.db.$count(
        operatingSystemReleaseTable,
        eq(operatingSystemReleaseTable.familyId, input.id),
      )
      if (used > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Releases still belong to this family",
        })
      }

      const [family] = await ctx.db
        .delete(operatingSystemFamilyTable)
        .where(eq(operatingSystemFamilyTable.id, input.id))
        .returning()
      if (!family) notFound("Family")

      await logActivity(ctx.db, "os_family_deleted", {
        ...adminActor(ctx),
        metadata: { name: family.name },
        referenceId: family.id,
        referenceType: "platform",
      })

      return { id: family.id }
    }),

  list: adminProcedure
    .output(
      z.array(
        selectOperatingSystemFamilySchema.extend({ releaseCount: z.number() }),
      ),
    )
    .query(async ({ ctx }) => {
      const [families, usage] = await Promise.all([
        ctx.db.query.operatingSystemFamilyTable.findMany({
          orderBy: (f, { asc }) => asc(f.name),
          with: { category: true },
        }),
        ctx.db
          .select({ count: count(), id: operatingSystemReleaseTable.familyId })
          .from(operatingSystemReleaseTable)
          .groupBy(operatingSystemReleaseTable.familyId),
      ])

      return families.map((family) => ({
        ...family,
        releaseCount: usage.find((u) => u.id === family.id)?.count ?? 0,
      }))
    }),

  update: adminProcedure
    .input(
      operatingSystemFamilyInputSchema.partial().extend({ id: z.string() }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...values } = input
      await assertCategoryExists(ctx.db, values.categoryId)
      await assertCatalogIconExists(ctx.db, values.icon)

      const [family] = await ctx.db
        .update(operatingSystemFamilyTable)
        .set(values)
        .where(eq(operatingSystemFamilyTable.id, id))
        .returning()
        .catch(uniqueConflict)
      if (!family) notFound("Family")

      await logActivity(ctx.db, "os_family_updated", {
        ...adminActor(ctx),
        metadata: { name: family.name },
        referenceId: family.id,
        referenceType: "platform",
      })

      return { id: family.id }
    }),
})
