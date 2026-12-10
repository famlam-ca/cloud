import {
  IconQuestionMark,
  IconStack,
  IconStack2,
  IconStack2Filled,
  IconStack3,
  IconStack3Filled,
  IconStackFilled,
} from "@tabler/icons-react"

import { Icons } from "@/components/icons"
import type {
  OperatingSystem,
  OperatingSystemCategoryEnum,
  OperatingSystemFamilyEnum,
} from "@/modules/catalog/schemas/operating-system"
import type { ResourcePlan } from "@/modules/catalog/schemas/resource-plan"

/** Plan and instance memory is stored in MiB; show it the way people configure it. */
export function formatMemory(mib: number) {
  if (mib < 1024) return `${mib} MB`
  const gib = mib / 1024
  return `${Number.isInteger(gib) ? gib : gib.toFixed(1)} GB`
}

export function getResourcePlanIcon(
  planSlug: ResourcePlan["slug"] | undefined,
) {
  switch (planSlug) {
    case "micro":
      return IconStack
    case "small":
      return IconStackFilled
    case "medium":
      return IconStack2
    case "large":
      return IconStack2Filled
    case "xlarge":
      return IconStack3
    case "2x-large":
      return IconStack3Filled
    default:
      return IconQuestionMark
  }
}

export function getOperatingSystemCategoryIcon(
  category: OperatingSystemCategoryEnum | undefined,
) {
  switch (category) {
    case "linux":
      return Icons.linux
    case "windows":
      return Icons.windows
    default:
      return IconQuestionMark
  }
}

export function getOperatingSystemFamilyIcon(
  os: OperatingSystemFamilyEnum | undefined,
) {
  switch (os) {
    case "ubuntu":
      return Icons.ubuntu
    case "debian":
      return Icons.debian
    case "centos":
      return Icons.centOS
    case "fedora":
      return Icons.fedoraLinux
    case "windows":
      return Icons.windows
    case "windows server":
      return Icons.windows
    default:
      return IconQuestionMark
  }
}

export function getOperatingSystemStatusColor(
  status: OperatingSystem["status"],
) {
  switch (status) {
    case "active":
      return "border-l-green-500/50 text-green-500"
    case "inactive":
      return "border-l-yellow-500/50 text-yellow-500"
    case "deprecated":
      return "border-l-destructive/50 text-destructive"
    default:
      return "border-gray-500 text-gray-500"
  }
}

export function getResourcePlanStatusColor(status: ResourcePlan["status"]) {
  switch (status) {
    case "active":
      return "border-l-green-500/50 text-green-500"
    case "inactive":
      return "border-l-yellow-500/50 text-yellow-500"
    case "deprecated":
      return "border-l-destructive/50 text-destructive"
    default:
      return "border-gray-500 text-gray-500"
  }
}
