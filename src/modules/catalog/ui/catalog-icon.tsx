import type { Icon as TablerIcon } from "@tabler/icons-react"
import {
  IconAntennaBars1,
  IconAntennaBars2,
  IconAntennaBars3,
  IconAntennaBars4,
  IconAntennaBars5,
  IconAtom,
  IconBolt,
  IconBook,
  IconBox,
  IconBoxMultiple,
  IconBrain,
  IconBrandAndroid,
  IconBrandApple,
  IconBrandDebian,
  IconBrandDocker,
  IconBrandRedhat,
  IconBrandUbuntu,
  IconBrandWindows,
  IconBriefcase,
  IconChartLine,
  IconCloud,
  IconCode,
  IconContainer,
  IconCpu,
  IconCpu2,
  IconCrown,
  IconCube,
  IconDatabase,
  IconDeviceDesktop,
  IconDeviceGamepad2,
  IconDeviceLaptop,
  IconDiamond,
  IconDisc,
  IconFeather,
  IconFlame,
  IconFlask,
  IconGauge,
  IconGitBranch,
  IconLeaf,
  IconPackage,
  IconPlant2,
  IconPuzzle,
  IconRobot,
  IconRocket,
  IconSchool,
  IconSeedling,
  IconServer,
  IconServer2,
  IconServerBolt,
  IconShieldCheck,
  IconStack,
  IconStack2,
  IconStack2Filled,
  IconStack3,
  IconStack3Filled,
  IconStackFilled,
  IconStar,
  IconTerminal2,
  IconTrophy,
  IconUser,
  IconUsers,
  IconWorld,
} from "@tabler/icons-react"
import { cn } from "cn"
import type * as React from "react"
import { createElement } from "react"

import type { CatalogGlyphKey } from "../schemas/icon"
import { catalogIconSrc, parseCatalogIcon } from "../schemas/icon"

export const CATALOG_GLYPH_COMPONENTS = {
  "antenna-bars-1": IconAntennaBars1,
  "antenna-bars-2": IconAntennaBars2,
  "antenna-bars-3": IconAntennaBars3,
  "antenna-bars-4": IconAntennaBars4,
  "antenna-bars-5": IconAntennaBars5,
  atom: IconAtom,
  bolt: IconBolt,
  book: IconBook,
  box: IconBox,
  "box-multiple": IconBoxMultiple,
  brain: IconBrain,
  "brand-android": IconBrandAndroid,
  "brand-apple": IconBrandApple,
  "brand-debian": IconBrandDebian,
  "brand-docker": IconBrandDocker,
  "brand-redhat": IconBrandRedhat,
  "brand-ubuntu": IconBrandUbuntu,
  "brand-windows": IconBrandWindows,
  briefcase: IconBriefcase,
  "chart-line": IconChartLine,
  cloud: IconCloud,
  code: IconCode,
  container: IconContainer,
  cpu: IconCpu,
  "cpu-2": IconCpu2,
  crown: IconCrown,
  cube: IconCube,
  database: IconDatabase,
  "device-desktop": IconDeviceDesktop,
  "device-gamepad": IconDeviceGamepad2,
  "device-laptop": IconDeviceLaptop,
  diamond: IconDiamond,
  disc: IconDisc,
  feather: IconFeather,
  flame: IconFlame,
  flask: IconFlask,
  gauge: IconGauge,
  "git-branch": IconGitBranch,
  leaf: IconLeaf,
  package: IconPackage,
  plant: IconPlant2,
  puzzle: IconPuzzle,
  robot: IconRobot,
  rocket: IconRocket,
  school: IconSchool,
  seedling: IconSeedling,
  server: IconServer,
  "server-2": IconServer2,
  "server-bolt": IconServerBolt,
  "shield-check": IconShieldCheck,
  stack: IconStack,
  "stack-2": IconStack2,
  "stack-2-filled": IconStack2Filled,
  "stack-3": IconStack3,
  "stack-3-filled": IconStack3Filled,
  "stack-filled": IconStackFilled,
  star: IconStar,
  terminal: IconTerminal2,
  trophy: IconTrophy,
  user: IconUser,
  users: IconUsers,
  world: IconWorld,
} as const satisfies Record<CatalogGlyphKey, TablerIcon>

export type CatalogIconComponent = React.ComponentType<{
  "aria-hidden"?: boolean
  className?: string
}>

export const DEFAULT_PLAN_ICON = IconServer
export const DEFAULT_OS_ICON = IconDisc

const imageIcons = new Map<string, CatalogIconComponent>()

function imageIcon(src: string): CatalogIconComponent {
  const cached = imageIcons.get(src)
  if (cached) return cached

  function CatalogImageIcon({ className }: { className?: string }) {
    return (
      <img
        alt=""
        aria-hidden
        className={cn("shrink-0 object-contain", className)}
        decoding="async"
        draggable={false}
        loading="lazy"
        src={src}
      />
    )
  }
  imageIcons.set(src, CatalogImageIcon)
  return CatalogImageIcon
}

export function getCatalogIcon(
  value: string | null | undefined,
  fallback: CatalogIconComponent,
): CatalogIconComponent {
  const ref = parseCatalogIcon(value)
  if (!ref) return fallback
  if (ref.kind === "glyph") return CATALOG_GLYPH_COMPONENTS[ref.key]
  return imageIcon(catalogIconSrc(ref) ?? "")
}

/** Renders a stored icon reference in place, for use inside a component. */
export function CatalogIcon({
  className,
  fallback,
  value,
}: {
  className?: string
  fallback: CatalogIconComponent
  value: string | null | undefined
}) {
  return createElement(getCatalogIcon(value, fallback), {
    "aria-hidden": true,
    className,
  })
}

type WithIcon = { icon: string | null } | null | undefined

export function getPlanIcon(plan: WithIcon) {
  return getCatalogIcon(plan?.icon, DEFAULT_PLAN_ICON)
}

export function getCategoryIcon(category: WithIcon) {
  return getCatalogIcon(category?.icon, DEFAULT_OS_ICON)
}

export function getFamilyIcon(
  family: { category?: WithIcon; icon: string | null } | null | undefined,
) {
  return getCatalogIcon(family?.icon ?? family?.category?.icon, DEFAULT_OS_ICON)
}
