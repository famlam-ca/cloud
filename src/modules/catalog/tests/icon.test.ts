import { readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

import {
  catalogImageName,
  checkCatalogImage,
} from "@/modules/catalog/helpers/image"
import {
  CATALOG_GLYPHS,
  CATALOG_IMAGE_MAX_BYTES,
  CATALOG_LOGOS,
  catalogIconSchema,
  catalogIconSrc,
  parseCatalogIcon,
} from "@/modules/catalog/schemas/icon"
import { CATALOG_GLYPH_COMPONENTS } from "@/modules/catalog/ui/catalog-icon"

const IMAGE_ID = "0b6f4f39-2c55-4b8e-9d4f-5f2b8a1c9e10"

describe("catalog icon references", () => {
  it("reads glyphs, logos and uploaded images", () => {
    expect(parseCatalogIcon("glyph:server")).toEqual({
      key: "server",
      kind: "glyph",
    })
    expect(parseCatalogIcon("logo:ubuntu")).toEqual({
      key: "ubuntu",
      kind: "logo",
    })
    expect(parseCatalogIcon(`image:${IMAGE_ID}`)).toEqual({
      id: IMAGE_ID,
      kind: "image",
    })
  })

  it("rejects anything it doesn't know", () => {
    for (const value of [
      null,
      undefined,
      "",
      "server",
      "glyph:",
      "glyph:not-a-glyph",
      "glyph:toString",
      "logo:../../etc/passwd",
      "image:not-a-uuid",
      `image:${IMAGE_ID}/../x`,
      "https://example.com/logo.png",
    ]) {
      expect(parseCatalogIcon(value)).toBeNull()
    }
  })

  it("validates admin input but allows null for the default", () => {
    expect(catalogIconSchema.parse(null)).toBeNull()
    expect(catalogIconSchema.parse("logo:debian")).toBe("logo:debian")
    expect(catalogIconSchema.safeParse("glyph:nope").success).toBe(false)
  })

  it("points logos and uploads at where they are served", () => {
    expect(catalogIconSrc({ key: "debian", kind: "logo" })).toBe(
      "/catalog/logos/debian.svg",
    )
    expect(catalogIconSrc({ id: IMAGE_ID, kind: "image" })).toBe(
      `/api/catalog/images/${IMAGE_ID}`,
    )
    expect(catalogIconSrc({ key: "cpu", kind: "glyph" })).toBeNull()
  })

  it("has a component for every glyph", () => {
    for (const key of Object.keys(CATALOG_GLYPHS)) {
      expect(CATALOG_GLYPH_COMPONENTS).toHaveProperty(key)
    }
  })

  it("has an SVG for every logo, and no SVG without an entry", () => {
    const dir = path.join(process.cwd(), "public/catalog/logos")
    const files = readdirSync(dir)
      .filter((file) => file.endsWith(".svg"))
      .map((file) => file.slice(0, -".svg".length))
      .toSorted()
    expect(files).toEqual(Object.keys(CATALOG_LOGOS).toSorted())
  })
})

describe("uploaded icon images", () => {
  const encode = (text: string) => new TextEncoder().encode(text)

  it("recognises PNG and WebP by their bytes", () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
    ])
    expect(checkCatalogImage(png)).toEqual({
      contentType: "image/png",
      ok: true,
    })
    const webp = encode("RIFF\0\0\0\0WEBPVP8 ")
    expect(checkCatalogImage(webp)).toEqual({
      contentType: "image/webp",
      ok: true,
    })
  })

  it("accepts a plain SVG", () => {
    const svg = encode(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="#f00"/></svg>',
    )
    expect(checkCatalogImage(svg)).toEqual({
      contentType: "image/svg+xml",
      ok: true,
    })
  })

  it.each([
    ["<svg><script>alert(1)</script></svg>", "scripts"],
    ['<svg onload="alert(1)"></svg>', "event handlers"],
    [
      '<svg><a href="javascript:alert(1)"><path/></a></svg>',
      "javascript: links",
    ],
    ["<svg><foreignObject><div/></foreignObject></svg>", "embedded documents"],
    ['<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>', "DOCTYPE"],
  ])("refuses an SVG with %s", (text, reason) => {
    const result = checkCatalogImage(encode(text))
    expect(result.ok).toBe(false)
    expect(!result.ok && result.message).toContain(reason)
  })

  it("refuses other files, empty files and files that are too large", () => {
    expect(checkCatalogImage(encode("GIF89a")).ok).toBe(false)
    expect(checkCatalogImage(new Uint8Array([0xff, 0xd8, 0xff])).ok).toBe(false)
    expect(checkCatalogImage(new Uint8Array()).ok).toBe(false)
    const big = new Uint8Array(CATALOG_IMAGE_MAX_BYTES + 1)
    big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(checkCatalogImage(big)).toMatchObject({ ok: false })
  })

  it("names an upload after its file", () => {
    expect(catalogImageName("rocky_linux-logo.svg")).toBe("rocky linux logo")
    expect(catalogImageName(".svg")).toBe("Uploaded icon")
  })
})
