import { createSelectSchema } from "drizzle-zod"
import * as z from "zod"

import { env } from "@/env"
import {
  operatingSystemCategoryTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
  operatingSystemTable,
} from "@/server/db/schema"

import { catalogIconOutputSchema, catalogIconSchema } from "./icon"

export type OperatingSystem = typeof operatingSystemTable.$inferInsert

const timestamps = {
  createdAt: z.coerce.date().optional(),
  updatedAt: z.coerce.date().optional(),
}

const operatingSystemSchemaConstraints = {
  ...timestamps,
  pveVmid: z
    .int()
    .min(env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE[0])
    .max(env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE[1]),
}

export const selectOperatingSystemCategorySchema = createSelectSchema(
  operatingSystemCategoryTable,
  { ...timestamps, icon: catalogIconOutputSchema },
)

export const selectOperatingSystemFamilySchema = createSelectSchema(
  operatingSystemFamilyTable,
  { ...timestamps, icon: catalogIconOutputSchema },
).extend({
  category: selectOperatingSystemCategorySchema.optional(),
})

export const selectOperatingSystemReleaseSchema = createSelectSchema(
  operatingSystemReleaseTable,
  timestamps,
).extend({
  family: selectOperatingSystemFamilySchema.optional(),
})

export const selectOperatingSystemSchema = createSelectSchema(
  operatingSystemTable,
  operatingSystemSchemaConstraints,
)
  .omit({ imageUrl: true })
  .extend({
    release: selectOperatingSystemReleaseSchema.optional(),
  })

export const operatingSystemWith = {
  release: { with: { family: { with: { category: true } } } },
} as const

export const catalogSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, digits and dashes")

export const operatingSystemCategoryInputSchema = z.object({
  icon: catalogIconSchema,
  name: z.string().trim().min(1).max(40),
  slug: catalogSlugSchema,
})

export const operatingSystemFamilyInputSchema = z.object({
  categoryId: z.string().min(1),
  icon: catalogIconSchema,
  name: z.string().trim().min(1).max(40),
  slug: catalogSlugSchema,
})
