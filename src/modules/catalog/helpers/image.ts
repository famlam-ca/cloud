import type { CatalogImageType } from "../schemas/icon"
import { CATALOG_IMAGE_MAX_BYTES } from "../schemas/icon"

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  return signature.every((byte, i) => bytes[offset + i] === byte)
}

function ascii(text: string) {
  return Array.from({ length: text.length }, (_, i) => text.charCodeAt(i))
}

const SVG_FORBIDDEN = [
  { label: "scripts", pattern: /<script[\s>/]/i },
  { label: "event handlers", pattern: /\son[a-z]+\s*=/i },
  { label: "javascript: links", pattern: /javascript\s*:/i },
  {
    label: "embedded documents",
    pattern: /<(foreignObject|iframe|embed|object)[\s>/]/i,
  },
  { label: "DOCTYPE or entity declarations", pattern: /<!(DOCTYPE|ENTITY)/i },
]

export type CatalogImageCheck =
  | { contentType: CatalogImageType; ok: true }
  | { message: string; ok: false }

export function checkCatalogImage(bytes: Uint8Array): CatalogImageCheck {
  if (bytes.length === 0) return { message: "The file is empty.", ok: false }
  if (bytes.length > CATALOG_IMAGE_MAX_BYTES) {
    return {
      message: `The file is ${Math.ceil(bytes.length / 1024)} KB; icons can be at most ${CATALOG_IMAGE_MAX_BYTES / 1024} KB.`,
      ok: false,
    }
  }

  if (startsWith(bytes, PNG_SIGNATURE)) {
    return { contentType: "image/png", ok: true }
  }
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return { contentType: "image/webp", ok: true }
  }

  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return { message: "Use an SVG, PNG or WebP image.", ok: false }
  }
  if (!/<svg[\s>]/i.test(text)) {
    return { message: "Use an SVG, PNG or WebP image.", ok: false }
  }
  const forbidden = SVG_FORBIDDEN.filter((rule) => rule.pattern.test(text))
  if (forbidden.length > 0) {
    return {
      message: `This SVG contains ${forbidden.map((rule) => rule.label).join(", ")}, which icons can't use.`,
      ok: false,
    }
  }
  return { contentType: "image/svg+xml", ok: true }
}

export function catalogImageName(fileName: string) {
  const base = fileName.replace(/\.[a-z0-9]+$/i, "").replaceAll(/[-_]+/g, " ")
  return base.trim().slice(0, 60) || "Uploaded icon"
}
