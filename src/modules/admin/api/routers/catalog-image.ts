import { desc } from "drizzle-orm"
import * as z from "zod"

import { CATALOG_IMAGE_MAX_BYTES } from "@/modules/catalog/schemas/icon"
import { catalogImageRef } from "@/modules/catalog/schemas/icon"
import { storeCatalogImage } from "@/modules/catalog/services/image"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import { catalogImageTable } from "@/server/db/schema"

const catalogImageSchema = z.object({
  contentType: z.string(),
  icon: z.string(),
  id: z.string(),
  name: z.string(),
  size: z.number(),
})

const MAX_BASE64_LENGTH = Math.ceil(CATALOG_IMAGE_MAX_BYTES / 3) * 4 + 4

export const adminCatalogImageRouter = createTRPCRouter({
  list: adminProcedure
    .output(z.array(catalogImageSchema))
    .query(async ({ ctx }) => {
      const images = await ctx.db
        .select({
          contentType: catalogImageTable.contentType,
          id: catalogImageTable.id,
          name: catalogImageTable.name,
          size: catalogImageTable.size,
        })
        .from(catalogImageTable)
        .orderBy(desc(catalogImageTable.createdAt))

      return images.map((image) => ({
        ...image,
        icon: catalogImageRef(image.id),
      }))
    }),

  upload: adminProcedure
    .input(
      z.object({
        data: z.base64().max(MAX_BASE64_LENGTH, "The file is too large"),
        fileName: z.string().trim().min(1).max(200),
      }),
    )
    .output(catalogImageSchema)
    .mutation(async ({ ctx, input }) => {
      return await storeCatalogImage(ctx.db, {
        bytes: Buffer.from(input.data, "base64"),
        fileName: input.fileName,
      })
    }),
})
