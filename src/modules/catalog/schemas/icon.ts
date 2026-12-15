import * as z from "zod"

/**
 * Catalog icons (resource plans, OS categories and OS families) are stored as
 * a reference string, so admins can change them without a code change:
 *
 * - `glyph:<key>`: a monochrome icon from {@link CATALOG_GLYPHS}; takes the
 *   colour of the text around it.
 * - `logo:<key>`: a full-colour brand logo from {@link CATALOG_LOGOS}, served
 *   from `public/catalog/logos/<key>.svg`.
 * - `image:<uuid>`: an image an admin uploaded (`catalog_image` table), served
 *   from `/api/catalog/images/<uuid>`.
 *
 * Add a glyph here and in `CATALOG_GLYPH_COMPONENTS`; add a logo here and drop
 * its SVG into `public/catalog/logos/`.
 */

type IconEntry = {
  group: string
  keywords?: readonly string[]
  label: string
}

export const CATALOG_GLYPHS = {
  "antenna-bars-1": {
    group: "Tiers",
    keywords: ["level 1", "tier"],
    label: "Bars 1",
  },
  "antenna-bars-2": {
    group: "Tiers",
    keywords: ["level 2", "tier"],
    label: "Bars 2",
  },
  "antenna-bars-3": {
    group: "Tiers",
    keywords: ["level 3", "tier"],
    label: "Bars 3",
  },
  "antenna-bars-4": {
    group: "Tiers",
    keywords: ["level 4", "tier"],
    label: "Bars 4",
  },
  "antenna-bars-5": {
    group: "Tiers",
    keywords: ["level 5", "tier"],
    label: "Bars 5",
  },
  atom: {
    group: "Workloads",
    keywords: ["research", "science"],
    label: "Atom",
  },
  bolt: {
    group: "Sizes",
    keywords: ["fast", "performance", "power"],
    label: "Bolt",
  },
  book: {
    group: "Workloads",
    keywords: ["course", "docs", "study"],
    label: "Book",
  },
  box: { group: "Sizes", keywords: ["small", "basic"], label: "Box" },
  "box-multiple": {
    group: "Sizes",
    keywords: ["many", "bundle"],
    label: "Boxes",
  },
  brain: {
    group: "Workloads",
    keywords: ["ai", "ml", "machine learning", "gpu"],
    label: "Brain",
  },
  "brand-android": {
    group: "Operating systems",
    keywords: ["google", "mobile"],
    label: "Android",
  },
  "brand-apple": {
    group: "Operating systems",
    keywords: ["macos", "mac"],
    label: "Apple",
  },
  "brand-debian": {
    group: "Operating systems",
    keywords: ["linux"],
    label: "Debian",
  },
  "brand-docker": {
    group: "Operating systems",
    keywords: ["container"],
    label: "Docker",
  },
  "brand-redhat": {
    group: "Operating systems",
    keywords: ["rhel", "linux"],
    label: "Red Hat",
  },
  "brand-ubuntu": {
    group: "Operating systems",
    keywords: ["linux"],
    label: "Ubuntu",
  },
  "brand-windows": {
    group: "Operating systems",
    keywords: ["microsoft"],
    label: "Windows",
  },
  briefcase: {
    group: "Workloads",
    keywords: ["business", "office", "work"],
    label: "Briefcase",
  },
  "chart-line": {
    group: "Workloads",
    keywords: ["analytics", "data", "metrics"],
    label: "Chart",
  },
  cloud: { group: "Hardware", keywords: ["hosting"], label: "Cloud" },
  code: {
    group: "Workloads",
    keywords: ["development", "dev", "programming"],
    label: "Code",
  },
  container: {
    group: "Hardware",
    keywords: ["docker", "kubernetes"],
    label: "Container",
  },
  cpu: {
    group: "Hardware",
    keywords: ["processor", "compute", "vcpu"],
    label: "CPU",
  },
  "cpu-2": {
    group: "Hardware",
    keywords: ["processor", "compute", "vcpu"],
    label: "CPU 2",
  },
  crown: { group: "Sizes", keywords: ["premium", "top"], label: "Crown" },
  cube: { group: "Sizes", keywords: ["small", "block"], label: "Cube" },
  database: {
    group: "Hardware",
    keywords: ["storage", "sql", "data"],
    label: "Database",
  },
  "device-desktop": {
    group: "Hardware",
    keywords: ["workstation", "pc", "gui"],
    label: "Desktop",
  },
  "device-gamepad": {
    group: "Workloads",
    keywords: ["game", "gaming", "server"],
    label: "Gamepad",
  },
  "device-laptop": {
    group: "Hardware",
    keywords: ["notebook", "dev"],
    label: "Laptop",
  },
  diamond: { group: "Sizes", keywords: ["premium", "pro"], label: "Diamond" },
  disc: {
    group: "Operating systems",
    keywords: ["image", "iso", "install"],
    label: "Disc",
  },
  feather: {
    group: "Sizes",
    keywords: ["light", "micro", "tiny", "small"],
    label: "Feather",
  },
  flame: { group: "Sizes", keywords: ["hot", "performance"], label: "Flame" },
  flask: {
    group: "Workloads",
    keywords: ["lab", "test", "experiment"],
    label: "Flask",
  },
  gauge: { group: "Sizes", keywords: ["performance", "speed"], label: "Gauge" },
  "git-branch": {
    group: "Workloads",
    keywords: ["ci", "build", "runner"],
    label: "Git branch",
  },
  leaf: { group: "Sizes", keywords: ["light", "small", "eco"], label: "Leaf" },
  package: { group: "Sizes", keywords: ["medium", "bundle"], label: "Package" },
  plant: { group: "Sizes", keywords: ["grow", "small"], label: "Plant" },
  puzzle: {
    group: "Workloads",
    keywords: ["plugin", "extension"],
    label: "Puzzle",
  },
  robot: {
    group: "Workloads",
    keywords: ["bot", "automation", "ai"],
    label: "Robot",
  },
  rocket: {
    group: "Sizes",
    keywords: ["large", "fast", "launch", "xl"],
    label: "Rocket",
  },
  school: {
    group: "Workloads",
    keywords: ["student", "teaching", "course", "education"],
    label: "School",
  },
  seedling: {
    group: "Sizes",
    keywords: ["tiny", "starter", "micro"],
    label: "Seedling",
  },
  server: {
    group: "Hardware",
    keywords: ["host", "machine", "vm"],
    label: "Server",
  },
  "server-2": {
    group: "Hardware",
    keywords: ["host", "machine", "vm", "rack"],
    label: "Server rack",
  },
  "server-bolt": {
    group: "Hardware",
    keywords: ["host", "performance", "xl"],
    label: "Server bolt",
  },
  "shield-check": {
    group: "Workloads",
    keywords: ["security", "secure"],
    label: "Shield",
  },
  stack: { group: "Stacks", keywords: ["layer"], label: "Stack" },
  "stack-2": { group: "Stacks", keywords: ["layer"], label: "Stack 2" },
  "stack-2-filled": {
    group: "Stacks",
    keywords: ["layer"],
    label: "Stack 2 (filled)",
  },
  "stack-3": { group: "Stacks", keywords: ["layer"], label: "Stack 3" },
  "stack-3-filled": {
    group: "Stacks",
    keywords: ["layer"],
    label: "Stack 3 (filled)",
  },
  "stack-filled": {
    group: "Stacks",
    keywords: ["layer"],
    label: "Stack (filled)",
  },
  star: { group: "Sizes", keywords: ["favorite", "featured"], label: "Star" },
  terminal: {
    group: "Workloads",
    keywords: ["shell", "cli", "console", "linux"],
    label: "Terminal",
  },
  trophy: { group: "Sizes", keywords: ["best", "top"], label: "Trophy" },
  user: { group: "Workloads", keywords: ["personal", "single"], label: "User" },
  users: {
    group: "Workloads",
    keywords: ["team", "group", "shared"],
    label: "Users",
  },
  world: {
    group: "Workloads",
    keywords: ["web", "website", "internet"],
    label: "Globe",
  },
} as const satisfies Record<string, IconEntry>

export const CATALOG_LOGOS = {
  "alma-linux": {
    group: "Linux",
    keywords: ["rhel", "almalinux"],
    label: "AlmaLinux",
  },
  "alpine-linux": {
    group: "Linux",
    keywords: ["alpine"],
    label: "Alpine Linux",
  },
  "arch-linux": { group: "Linux", keywords: ["arch"], label: "Arch Linux" },
  centos: { group: "Linux", keywords: ["rhel", "stream"], label: "CentOS" },
  debian: { group: "Linux", label: "Debian" },
  docker: { group: "Appliances", keywords: ["container"], label: "Docker" },
  elementary: {
    group: "Linux",
    keywords: ["elementary os"],
    label: "elementary OS",
  },
  fedora: { group: "Linux", label: "Fedora" },
  freebsd: { group: "BSD", label: "FreeBSD" },
  gentoo: { group: "Linux", label: "Gentoo" },
  "home-assistant": {
    group: "Appliances",
    keywords: ["hass", "smart home"],
    label: "Home Assistant",
  },
  "kali-linux": {
    group: "Linux",
    keywords: ["kali", "security", "pentest"],
    label: "Kali Linux",
  },
  kubernetes: {
    group: "Appliances",
    keywords: ["k8s", "k3s", "container"],
    label: "Kubernetes",
  },
  linux: {
    group: "Linux",
    keywords: ["tux", "penguin", "generic"],
    label: "Linux (Tux)",
  },
  "linux-mint": { group: "Linux", keywords: ["mint"], label: "Linux Mint" },
  manjaro: { group: "Linux", label: "Manjaro" },
  netbsd: { group: "BSD", label: "NetBSD" },
  nixos: { group: "Linux", keywords: ["nix"], label: "NixOS" },
  openbsd: { group: "BSD", label: "OpenBSD" },
  opensuse: {
    group: "Linux",
    keywords: ["suse", "leap", "tumbleweed"],
    label: "openSUSE",
  },
  "pop-os": { group: "Linux", keywords: ["pop", "system76"], label: "Pop!_OS" },
  proxmox: {
    group: "Appliances",
    keywords: ["pve", "hypervisor"],
    label: "Proxmox",
  },
  "raspberry-pi": {
    group: "Linux",
    keywords: ["raspbian", "pi"],
    label: "Raspberry Pi OS",
  },
  "red-hat": { group: "Linux", keywords: ["rhel", "redhat"], label: "Red Hat" },
  "rocky-linux": {
    group: "Linux",
    keywords: ["rhel", "rocky"],
    label: "Rocky Linux",
  },
  suse: { group: "Linux", keywords: ["sles", "enterprise"], label: "SUSE" },
  talos: {
    group: "Appliances",
    keywords: ["kubernetes", "k8s"],
    label: "Talos Linux",
  },
  truenas: {
    group: "Appliances",
    keywords: ["nas", "storage", "zfs"],
    label: "TrueNAS",
  },
  ubuntu: { group: "Linux", keywords: ["canonical"], label: "Ubuntu" },
  "void-linux": { group: "Linux", keywords: ["void"], label: "Void Linux" },
  windows: {
    group: "Windows",
    keywords: ["microsoft", "server"],
    label: "Windows",
  },
  zorin: { group: "Linux", keywords: ["zorin os"], label: "Zorin OS" },
} as const satisfies Record<string, IconEntry>

export type CatalogGlyphKey = keyof typeof CATALOG_GLYPHS
export type CatalogLogoKey = keyof typeof CATALOG_LOGOS

export type CatalogIconRef =
  | { key: CatalogGlyphKey; kind: "glyph" }
  | { key: CatalogLogoKey; kind: "logo" }
  | { id: string; kind: "image" }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function isKeyOf<T extends object>(
  record: T,
  key: string,
): key is keyof T & string {
  return Object.hasOwn(record, key)
}

/** Reads a stored icon reference; null if it is empty or unknown. */
export function parseCatalogIcon(
  value: string | null | undefined,
): CatalogIconRef | null {
  if (!value) return null
  const colon = value.indexOf(":")
  if (colon === -1) return null
  const kind = value.slice(0, colon)
  const rest = value.slice(colon + 1)
  if (kind === "glyph" && isKeyOf(CATALOG_GLYPHS, rest)) {
    return { key: rest, kind }
  }
  if (kind === "logo" && isKeyOf(CATALOG_LOGOS, rest)) {
    return { key: rest, kind }
  }
  if (kind === "image" && UUID.test(rest)) return { id: rest, kind }
  return null
}

export function catalogImageRef(id: string) {
  return `image:${id}`
}

/** Where an image-backed icon is served from; null for glyphs. */
export function catalogIconSrc(ref: CatalogIconRef) {
  if (ref.kind === "logo") return `/catalog/logos/${ref.key}.svg`
  if (ref.kind === "image") return `/api/catalog/images/${ref.id}`
  return null
}

const ICON_DESCRIPTION =
  "Icon reference: `glyph:<name>` (monochrome icon), `logo:<name>` (served at /catalog/logos/<name>.svg) or `image:<id>` (served at /api/catalog/images/<id>). Null means the default icon."

/** An icon reference as admins send it: a known glyph, logo or uploaded image, or null for the default. */
export const catalogIconSchema = z
  .string()
  .max(80)
  .refine((value) => parseCatalogIcon(value) !== null, {
    message: "Unknown icon. Use glyph:<name>, logo:<name> or image:<id>.",
  })
  .nullable()
  .describe(ICON_DESCRIPTION)

export const catalogIconOutputSchema = z
  .string()
  .nullable()
  .describe(ICON_DESCRIPTION)

export const CATALOG_IMAGE_MAX_BYTES = 128 * 1024
export const CATALOG_IMAGE_TYPES = [
  "image/png",
  "image/svg+xml",
  "image/webp",
] as const
export type CatalogImageType = (typeof CATALOG_IMAGE_TYPES)[number]
