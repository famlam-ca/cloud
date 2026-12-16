import * as z from "zod"

import {
  catalogSlugSchema,
  operatingSystemFamilyInputSchema,
} from "@/modules/catalog/schemas/operating-system"

export const templateReleaseFamilySchema = z.discriminatedUnion("kind", [
  z.object({ id: z.string().min(1), kind: z.literal("existing") }),
  operatingSystemFamilyInputSchema.extend({
    categoryId: z.string().min(1).nullable(),
    kind: z.literal("new"),
    slug: catalogSlugSchema,
  }),
])

export const templateReleaseInputSchema = z.object({
  codename: z.string().trim().max(60).nullable(),
  family: templateReleaseFamilySchema,
  isLts: z.boolean(),
  version: z.string().trim().min(1, "Enter a version").max(20),
})

export type TemplateReleaseInput = z.infer<typeof templateReleaseInputSchema>
