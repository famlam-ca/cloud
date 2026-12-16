/**
 * Works out which OS release a template is (family, version, codename, LTS)
 * from its cloud image URL or, failing that, its name and slug.
 */

type KnownDistro = {
  /** Tokens that identify the distribution in a URL or name. */
  aliases: readonly string[]
  logo: string | null
  name: string
  rolling?: boolean
  slug: string
  versionPatterns: readonly RegExp[]
}

const UBUNTU_RELEASES = [
  ["bionic", "18.04", "bionic beaver"],
  ["focal", "20.04", "focal fossa"],
  ["jammy", "22.04", "jammy jellyfish"],
  ["kinetic", "22.10", "kinetic kudu"],
  ["lunar", "23.04", "lunar lobster"],
  ["mantic", "23.10", "mantic minotaur"],
  ["noble", "24.04", "noble numbat"],
  ["oracular", "24.10", "oracular oriole"],
  ["plucky", "25.04", "plucky puffin"],
  ["questing", "25.10", "questing quokka"],
  ["resolute", "26.04", "resolute raccoon"],
] as const

const DEBIAN_RELEASES = [
  ["buster", "10"],
  ["bullseye", "11"],
  ["bookworm", "12"],
  ["trixie", "13"],
  ["forky", "14"],
  ["duke", "15"],
] as const

/** In priority order: the first one whose alias appears wins. */
const KNOWN_DISTROS: readonly KnownDistro[] = [
  {
    aliases: ["ubuntu"],
    logo: "ubuntu",
    name: "Ubuntu",
    slug: "ubuntu",
    versionPatterns: [/(?:^|[^\d])(\d{2}\.\d{2})(?:[^\d]|$)/],
  },
  {
    aliases: ["debian"],
    logo: "debian",
    name: "Debian",
    slug: "debian",
    versionPatterns: [/debian[-_ ](\d+)/],
  },
  {
    aliases: ["fedora"],
    logo: "fedora",
    name: "Fedora",
    slug: "fedora",
    versionPatterns: [
      /releases\/(\d+)\//,
      /-(\d{2,3})-\d+(?:\.\d+)*\./,
      /fedora[-_ ](\d{2,3})/,
    ],
  },
  {
    aliases: ["rocky"],
    logo: "rocky-linux",
    name: "Rocky Linux",
    slug: "rocky-linux",
    versionPatterns: [
      /rocky[-_ ](?:linux[-_ ])?(\d+(?:\.\d+)?)/,
      /rocky\/(\d+(?:\.\d+)?)\//,
    ],
  },
  {
    aliases: ["almalinux", "alma"],
    logo: "alma-linux",
    name: "AlmaLinux",
    slug: "almalinux",
    versionPatterns: [
      /alma(?:linux)?[-_ ]?(\d+(?:\.\d+)?)/,
      /almalinux\/(\d+(?:\.\d+)?)\//,
    ],
  },
  {
    aliases: ["centos"],
    logo: "centos",
    name: "CentOS Stream",
    slug: "centos-stream",
    versionPatterns: [
      /genericcloud-(\d+)/,
      /centos\/(\d+)-stream/,
      /stream[-_ ](\d+)/,
      /centos[-_ ](?:stream[-_ ])?(\d+)/,
    ],
  },
  {
    aliases: ["opensuse", "leap"],
    logo: "opensuse",
    name: "openSUSE Leap",
    slug: "opensuse-leap",
    versionPatterns: [/leap[-_ :]*(\d+\.\d+)/, /opensuse[-_ ](\d+\.\d+)/],
  },
  {
    aliases: ["arch", "archlinux"],
    logo: "arch-linux",
    name: "Arch Linux",
    rolling: true,
    slug: "arch-linux",
    versionPatterns: [],
  },
  {
    aliases: ["alpine"],
    logo: "alpine-linux",
    name: "Alpine Linux",
    slug: "alpine-linux",
    versionPatterns: [/alpine[-_ ](\d+\.\d+)/, /\/v(\d+\.\d+)\//],
  },
]

export type ResolvedFamily = {
  aliases: readonly string[]
  icon: string | null
  name: string
  slug: string
}

export type ResolvedRelease = {
  codename: string | null
  family: ResolvedFamily
  isLts: boolean
  source: "name" | "url"
  version: string | null
}

function tokens(text: string) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function findDistro(...texts: string[]) {
  for (const text of texts) {
    const words = new Set(tokens(text))
    const distro = KNOWN_DISTROS.find((d) =>
      d.aliases.some((a) => words.has(a)),
    )
    if (distro) return distro
  }
  return null
}

function ubuntuIsLts(version: string) {
  const match = /^(\d{2})\.04$/.exec(version)
  return !!match && Number(match[1]) % 2 === 0
}

function versionOf(distro: KnownDistro, texts: string[]) {
  const words = new Set(texts.flatMap(tokens))

  if (distro.slug === "ubuntu") {
    const known = UBUNTU_RELEASES.find(([short]) => words.has(short))
    if (known) return { codename: known[2], version: known[1] }
  }
  if (distro.slug === "debian") {
    const known = DEBIAN_RELEASES.find(([codename]) => words.has(codename))
    if (known) return { codename: known[0], version: known[1] }
  }
  if (distro.rolling) return { codename: null, version: "rolling" }

  for (const text of texts) {
    for (const pattern of distro.versionPatterns) {
      const version = pattern.exec(text.toLowerCase())?.[1]
      if (version) return { codename: codenameFor(distro, version), version }
    }
  }
  return { codename: null, version: null }
}

function codenameFor(distro: KnownDistro, version: string) {
  if (distro.slug === "ubuntu") {
    return UBUNTU_RELEASES.find(([, v]) => v === version)?.[2] ?? null
  }
  if (distro.slug === "debian") {
    return DEBIAN_RELEASES.find(([, v]) => v === version)?.[0] ?? null
  }
  return null
}

function toFamily(distro: KnownDistro): ResolvedFamily {
  return {
    aliases: distro.aliases,
    icon: distro.logo ? `logo:${distro.logo}` : null,
    name: distro.name,
    slug: distro.slug,
  }
}

function urlParts(url: string) {
  try {
    const parsed = new URL(url)
    const path = decodeURIComponent(parsed.pathname)
    return { file: path.split("/").at(-1) ?? "", host: parsed.hostname, path }
  } catch {
    return null
  }
}

export function resolveReleaseFromUrl(url: string): ResolvedRelease | null {
  const parts = urlParts(url)
  if (!parts) return null
  const distro = findDistro(parts.file, parts.path, parts.host)
  if (!distro) return null
  const { codename, version } = versionOf(distro, [parts.file, parts.path])
  return {
    codename,
    family: toFamily(distro),
    isLts: distro.slug === "ubuntu" && !!version && ubuntuIsLts(version),
    source: "url",
    version,
  }
}

export function resolveReleaseFromName(
  name: string,
  slug = "",
): ResolvedRelease | null {
  const distro = findDistro(name, slug)
  if (!distro) return null
  const { codename, version } = versionOf(distro, [name, slug])
  const saysLts = [...tokens(name), ...tokens(slug)].includes("lts")
  return {
    codename,
    family: toFamily(distro),
    isLts:
      saysLts ||
      (distro.slug === "ubuntu" && !!version && ubuntuIsLts(version)),
    source: "name",
    version,
  }
}

export function resolveRelease({
  imageUrl,
  name,
  slug,
}: {
  imageUrl: string | null
  name: string
  slug: string
}): ResolvedRelease | null {
  const fromUrl = imageUrl ? resolveReleaseFromUrl(imageUrl) : null
  const fromName = resolveReleaseFromName(name, slug)
  if (!fromUrl) return fromName
  if (!fromUrl.version && fromName?.family.slug === fromUrl.family.slug) {
    return {
      ...fromUrl,
      codename: fromName.codename,
      isLts: fromName.isLts,
      version: fromName.version,
    }
  }
  return fromUrl
}

type FamilyLike = { id: string; name: string; slug: string }

export function findFamily<T extends FamilyLike>(
  families: readonly T[],
  resolved: ResolvedFamily,
): T | null {
  const aliases = new Set([...resolved.aliases, resolved.slug])
  return (
    families.find((f) => f.slug === resolved.slug) ??
    families.find(
      (f) => f.name.toLowerCase() === resolved.name.toLowerCase(),
    ) ??
    families.find((f) =>
      [...tokens(f.slug), ...tokens(f.name)].some((t) => aliases.has(t)),
    ) ??
    null
  )
}

/** Whether two versions name the same release ("9" and "9.5" do). */
export function versionsMatch(a: string, b: string) {
  const x = a.trim().toLowerCase()
  const y = b.trim().toLowerCase()
  return x === y || x.startsWith(`${y}.`) || y.startsWith(`${x}.`)
}

export function suggestTemplateName(resolved: ResolvedRelease) {
  const parts = [resolved.family.name]
  if (resolved.version && resolved.version !== "rolling") {
    parts.push(resolved.version)
  }
  if (resolved.isLts) parts.push("LTS")
  return parts.join(" ")
}

/**
 * Unlike `slugify` it keeps dots between characters, so versions
 * stay readable: "Ubuntu 24.04 LTS" > ubuntu-24.04-lts.
 */
export function templateSlug(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/-*\.[-.]*/g, ".")
    .replace(/^[.-]+|[.-]+$/g, "")
}
