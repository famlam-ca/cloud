export const IMAGE_FORMATS = ["qcow2", "raw", "vmdk"] as const
export type ImageFormat = (typeof IMAGE_FORMATS)[number]

export const CHECKSUM_ALGORITHMS = [
  "sha224",
  "sha256",
  "sha384",
  "sha512",
] as const
export type ChecksumAlgorithm = (typeof CHECKSUM_ALGORITHMS)[number]

export type Checksum = { algorithm: ChecksumAlgorithm; value: string }

export const CHECKSUM_FILES = ["SHA512SUMS", "SHA256SUMS", "CHECKSUM"] as const

const ALGORITHM_BY_HEX_LENGTH: Record<number, ChecksumAlgorithm> = {
  56: "sha224",
  64: "sha256",
  96: "sha384",
  128: "sha512",
}

export function imageFileName(url: string) {
  try {
    const name = new URL(url).pathname.split("/").at(-1) ?? ""
    return decodeURIComponent(name)
  } catch {
    return ""
  }
}

/**
 * Proxmox checks the real format when it imports the file, so a
 * mismatch fails the build instead of producing a broken disk.
 */
export function imageFormatFromUrl(url: string): ImageFormat | null {
  const extension = imageFileName(url).toLowerCase().split(".").at(-1)
  switch (extension) {
    case "img":
    case "qcow2":
      return "qcow2"
    case "raw":
      return "raw"
    case "vmdk":
      return "vmdk"
    default:
      return null
  }
}

export function checksumAlgorithmFor(hex: string): ChecksumAlgorithm | null {
  if (!/^[0-9a-f]+$/i.test(hex)) return null
  return ALGORITHM_BY_HEX_LENGTH[hex.length] ?? null
}

export function parseChecksum(input: string): Checksum | null {
  const match = /^(?:(sha224|sha256|sha384|sha512)[:=])?\s*([0-9a-f]+)$/i.exec(
    input.trim(),
  )
  if (!match) return null
  const [, prefix, hex = ""] = match
  const algorithm = checksumAlgorithmFor(hex)
  if (!algorithm) return null
  if (prefix && prefix.toLowerCase() !== algorithm) return null
  return { algorithm, value: hex.toLowerCase() }
}

function baseName(path: string) {
  return path.trim().replace(/^\.\//, "").split("/").at(-1) ?? ""
}

export function findChecksum(text: string, fileName: string): Checksum | null {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith("#")) continue

    const bsd = /^SHA(224|256|384|512)\s*\((.+)\)\s*=\s*([0-9a-f]+)$/i.exec(
      line,
    )
    const gnu = bsd ? null : /^([0-9a-f]+)\s+\*?(.+)$/i.exec(line)
    const [hex, name] = bsd ? [bsd[3], bsd[2]] : gnu ? [gnu[1], gnu[2]] : []
    if (!hex || !name || baseName(name) !== fileName) continue

    const algorithm = checksumAlgorithmFor(hex)
    if (algorithm) return { algorithm, value: hex.toLowerCase() }
  }
  return null
}

export function checksumFileUrls(imageUrl: string) {
  return CHECKSUM_FILES.map((file) => new URL(file, imageUrl).toString())
}

export function nextFreeVmid(
  used: Iterable<number>,
  [min, max]: readonly [number, number],
  after = min - 1,
): number | null {
  const taken = new Set(used)
  const start = Math.min(Math.max(after + 1, min), max)
  for (let vmid = start; vmid <= max; vmid++) {
    if (!taken.has(vmid)) return vmid
  }
  for (let vmid = min; vmid < start; vmid++) {
    if (!taken.has(vmid)) return vmid
  }
  return null
}

/**
 * The VMID a new template should get: one past the highest VMID the catalog
 * uses in `range`.
 */
export function suggestTemplateVmid(
  catalog: readonly number[],
  used: readonly number[],
  range: readonly [number, number],
): number | null {
  const [min, max] = range
  const inRange = catalog.filter((vmid) => vmid >= min && vmid <= max)
  const highest = inRange.length > 0 ? Math.max(...inRange) : min - 1
  return nextFreeVmid([...catalog, ...used], range, highest)
}

export function importFileName(
  slug: string,
  buildId: string,
  format: ImageFormat,
) {
  return `${slug}-${buildId.slice(0, 8)}.${format}`
}

/** The seed disk that goes with a downloaded image, by file name or volume. */
export function seedFileFor(image: string) {
  return image.replace(/\.[^.]+$/, "-seed.raw")
}
