import type { OperatingSystem } from "@/modules/catalog/schemas/operating-system"
import type { ResourcePlan } from "@/modules/catalog/schemas/resource-plan"

export function formatMemory(mib: number) {
  if (mib < 1024) return `${mib} MB`
  const gib = mib / 1024
  return `${Number.isInteger(gib) ? gib : gib.toFixed(1)} GB`
}

/**
 * How a release is named to users: its codename, else its version. Numeric
 * versions read as "Version 24.04"; others ("rolling") stand on their own.
 */
export function releaseLabel(release: {
  codename: string | null
  version: string
}) {
  if (release.codename) return release.codename
  return /^\d/.test(release.version)
    ? `Version ${release.version}`
    : release.version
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
