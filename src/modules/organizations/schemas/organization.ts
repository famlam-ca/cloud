import { createInsertSchema, createSelectSchema } from "drizzle-zod"
import * as z from "zod"

import { organization as organizationTable } from "@/server/db/schema"

const organizationSchemaConstraints = {
  createdAt: z.coerce.date().optional(),
}

export const insertOrganizationSchema = createInsertSchema(
  organizationTable,
  organizationSchemaConstraints,
)
export const selectOrganizationSchema = createSelectSchema(
  organizationTable,
  organizationSchemaConstraints,
)

export const createOrganizationSchema = insertOrganizationSchema.pick({
  logo: true,
  name: true,
})

export const organizationNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(60, "Name must be at most 60 characters")

/** An https image URL, or empty to clear the logo. */
export const organizationLogoSchema = z.union([
  z.url({ error: "Must be an https:// URL", protocol: /^https$/ }),
  z.literal(""),
])

export const updateOrganizationSchema = z
  .object({
    id: z.string().min(1),
    logo: organizationLogoSchema.nullish(),
    name: organizationNameSchema.optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.logo !== undefined,
    "At least one of 'name' or 'logo' must be provided",
  )

export const deleteOrganizationSchema = selectOrganizationSchema.pick({
  id: true,
})
