import { eq } from "drizzle-orm"

import { catalogImageTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

export async function getCatalogImage(db: DB, id: string) {
  const [image] = await db
    .select({
      contentType: catalogImageTable.contentType,
      data: catalogImageTable.data,
      sha256: catalogImageTable.sha256,
    })
    .from(catalogImageTable)
    .where(eq(catalogImageTable.id, id))
  return image ?? null
}
