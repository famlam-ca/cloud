import { TRPCError } from "@trpc/server"
import { eq } from "drizzle-orm"
import { createHash, randomUUID } from "node:crypto"

import { catalogImageTable } from "@/server/db/schema"
import type { DB, DBExecutor } from "@/server/db/utils"

import { catalogImageName, checkCatalogImage } from "../helpers/image"
import { catalogImageRef, parseCatalogIcon } from "../schemas/icon"

export type StoredCatalogImage = {
  contentType: string
  icon: string
  id: string
  name: string
  size: number
}

/**
 * Stores an uploaded icon. The same file uploaded twice is stored once, and
 * the second upload gets the first one back.
 */
export async function storeCatalogImage(
  db: DB,
  input: { bytes: Uint8Array; fileName: string },
): Promise<StoredCatalogImage> {
  const check = checkCatalogImage(input.bytes)
  if (!check.ok) {
    throw new TRPCError({ code: "BAD_REQUEST", message: check.message })
  }

  const sha256 = createHash("sha256").update(input.bytes).digest("hex")
  const columns = {
    contentType: catalogImageTable.contentType,
    id: catalogImageTable.id,
    name: catalogImageTable.name,
    size: catalogImageTable.size,
  }

  const [inserted] = await db
    .insert(catalogImageTable)
    .values({
      contentType: check.contentType,
      data: Buffer.from(input.bytes),
      id: randomUUID(),
      name: catalogImageName(input.fileName),
      sha256,
      size: input.bytes.length,
    })
    .onConflictDoNothing({ target: catalogImageTable.sha256 })
    .returning(columns)

  const image =
    inserted ??
    (
      await db
        .select(columns)
        .from(catalogImageTable)
        .where(eq(catalogImageTable.sha256, sha256))
    )[0]
  if (!image) throw new Error("The uploaded image could not be stored")

  return { ...image, icon: catalogImageRef(image.id) }
}

export async function assertCatalogIconExists(
  db: DBExecutor,
  value: string | null | undefined,
) {
  const ref = parseCatalogIcon(value)
  if (ref?.kind !== "image") return

  const [image] = await db
    .select({ id: catalogImageTable.id })
    .from(catalogImageTable)
    .where(eq(catalogImageTable.id, ref.id))
  if (!image) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That uploaded icon doesn't exist. Upload it again.",
    })
  }
}
