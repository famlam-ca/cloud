import { getCatalogImage } from "@/modules/catalog/queries/image"
import { parseCatalogIcon } from "@/modules/catalog/schemas/icon"
import { db } from "@/server/db"

/**
 * Serves an icon an admin uploaded for the catalog. Public like the catalog
 * itself. An image never changes (a new upload is a new id), so it is cached
 * for good. The CSP sandboxes an SVG opened directly, so it can't run script
 * on this origin even if it got past the upload check.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/catalog/images/[id]">,
) {
  const { id } = await ctx.params
  if (parseCatalogIcon(`image:${id}`) === null) {
    return new Response("Not Found", { status: 404 })
  }

  const image = await getCatalogImage(db, id)
  if (!image) return new Response("Not Found", { status: 404 })

  const headers = {
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Security-Policy":
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    ETag: `"${image.sha256}"`,
    "X-Content-Type-Options": "nosniff",
  }
  if (request.headers.get("if-none-match") === headers.ETag) {
    return new Response(null, { headers, status: 304 })
  }

  return new Response(new Uint8Array(image.data), {
    headers: { ...headers, "Content-Type": image.contentType },
  })
}
