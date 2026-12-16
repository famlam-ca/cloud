import { TRPCError } from "@trpc/server"
import { and, eq, or } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import type { UserActivityActor } from "@/modules/activity/services/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { assertCatalogIconExists } from "@/modules/catalog/services/image"
import {
  operatingSystemCategoryTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
} from "@/server/db/schema"
import type { DBExecutor } from "@/server/db/utils"
import { isUniqueConstraintError } from "@/server/db/utils"

import { STARTER_CATEGORY } from "../schemas/starter"
import type { TemplateReleaseInput } from "../schemas/template-release"

function badRequest(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message })
}

async function linuxCategory(db: DBExecutor, actor: UserActivityActor) {
  const match = or(
    eq(operatingSystemCategoryTable.slug, STARTER_CATEGORY.slug),
    eq(operatingSystemCategoryTable.name, STARTER_CATEGORY.name),
  )
  const [existing] = await db
    .select({ id: operatingSystemCategoryTable.id })
    .from(operatingSystemCategoryTable)
    .where(match)
  if (existing) return existing.id

  const id = randomUUID()
  await db
    .insert(operatingSystemCategoryTable)
    .values({ ...STARTER_CATEGORY, id })
  await logActivity(db, "os_category_created", {
    ...actor,
    metadata: { name: STARTER_CATEGORY.name },
    referenceId: id,
    referenceType: "platform",
  })
  return id
}

async function ensureFamily(
  db: DBExecutor,
  family: TemplateReleaseInput["family"],
  actor: UserActivityActor,
) {
  if (family.kind === "existing") {
    const [existing] = await db
      .select({
        id: operatingSystemFamilyTable.id,
        name: operatingSystemFamilyTable.name,
      })
      .from(operatingSystemFamilyTable)
      .where(eq(operatingSystemFamilyTable.id, family.id))
    if (!existing) badRequest("That family doesn't exist")
    return existing
  }

  await assertCatalogIconExists(db, family.icon)
  let categoryId = family.categoryId
  if (categoryId) {
    const [category] = await db
      .select({ id: operatingSystemCategoryTable.id })
      .from(operatingSystemCategoryTable)
      .where(eq(operatingSystemCategoryTable.id, categoryId))
    if (!category) badRequest("That category doesn't exist")
  } else {
    categoryId = await linuxCategory(db, actor)
  }

  const id = randomUUID()
  await db
    .insert(operatingSystemFamilyTable)
    .values({
      categoryId,
      icon: family.icon,
      id,
      name: family.name,
      slug: family.slug,
    })
    .catch((error: unknown) => {
      if (
        isUniqueConstraintError(error, "operating_system_family_slug_unique")
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `A family with the slug "${family.slug}" already exists. Pick it instead.`,
        })
      }
      throw error
    })
  await logActivity(db, "os_family_created", {
    ...actor,
    metadata: { name: family.name },
    referenceId: id,
    referenceType: "platform",
  })
  return { id, name: family.name }
}

export async function ensureTemplateRelease(
  db: DBExecutor,
  input: TemplateReleaseInput,
  actor: UserActivityActor,
) {
  const family = await ensureFamily(db, input.family, actor)

  const [existing] = await db
    .select({ id: operatingSystemReleaseTable.id })
    .from(operatingSystemReleaseTable)
    .where(
      and(
        eq(operatingSystemReleaseTable.familyId, family.id),
        eq(operatingSystemReleaseTable.version, input.version),
      ),
    )
  if (existing) return existing.id

  const id = randomUUID()
  await db.insert(operatingSystemReleaseTable).values({
    codename: input.codename || null,
    familyId: family.id,
    id,
    isLts: input.isLts,
    version: input.version,
  })
  await logActivity(db, "os_release_created", {
    ...actor,
    metadata: { name: `${family.name} ${input.version}` },
    referenceId: id,
    referenceType: "platform",
  })
  return id
}
