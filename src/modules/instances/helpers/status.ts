import type {
  InstancePowerActionEnum,
  InstanceStatusEnum,
} from "@/modules/instances/schemas/instance"

/** Statuses that change on their own soon, so the UI should keep polling. */
export const TRANSITIONAL_STATUSES: InstanceStatusEnum[] = [
  "queued",
  "provisioning",
  "starting",
  "stopping",
  "restarting",
  "pending_deletion",
  "deleting",
]

export function isTransitionalStatus(status: InstanceStatusEnum) {
  return TRANSITIONAL_STATUSES.includes(status)
}

/** Statuses an instance must be in for each power action to be accepted. */
export const POWER_ACTION_SOURCE_STATUSES: Record<
  InstancePowerActionEnum,
  InstanceStatusEnum[]
> = {
  reboot: ["running"],
  shutdown: ["running"],
  start: ["stopped"],
  stop: [
    "queued",
    "provisioning",
    "starting",
    "running",
    "stopping",
    "restarting",
    "pending_deletion",
    "deleting",
    "deleted",
    "failed",
  ],
}

/** The status an instance moves into while a power action runs. */
export const POWER_ACTION_TRANSIENT_STATUS: Record<
  InstancePowerActionEnum,
  InstanceStatusEnum
> = {
  reboot: "restarting",
  shutdown: "stopping",
  start: "starting",
  stop: "stopping",
}

export function canRequestPowerAction(
  status: InstanceStatusEnum,
  action: InstancePowerActionEnum,
) {
  return POWER_ACTION_SOURCE_STATUSES[action].includes(status)
}

export function isInstanceDeletable(status: InstanceStatusEnum) {
  return (
    status !== "provisioning" &&
    status !== "pending_deletion" &&
    status !== "deleting" &&
    status !== "deleted"
  )
}

/**
 * Coarse buckets for filtering and summaries. Anything moving between states
 * counts as `busy`.
 */
export type InstanceStatusGroup = "busy" | "failed" | "running" | "stopped"

export function getInstanceStatusGroup(
  status: InstanceStatusEnum,
): InstanceStatusGroup {
  if (status === "running") return "running"
  if (status === "failed") return "failed"
  if (isTransitionalStatus(status)) return "busy"
  return "stopped"
}

export function getInstanceStatusColor(status: InstanceStatusEnum) {
  switch (status) {
    case "deleted":
    case "deleting":
    case "failed":
      return "bg-destructive"
    case "stopped":
      return "bg-gray-500"
    case "stopping":
    case "pending_deletion":
    case "restarting":
      return "bg-amber-500"
    case "queued":
    case "provisioning":
      return "bg-primary"
    case "starting":
    case "running":
      return "bg-green-500"
    default:
      return "bg-gray-500"
  }
}

export function getInstanceStatusAnimation(status: InstanceStatusEnum) {
  return isTransitionalStatus(status) ? "animate-pulse" : ""
}

/** Badge variant matching `getInstanceStatusColor`. */
export function getInstanceStatusBadgeVariant(status: InstanceStatusEnum) {
  switch (getInstanceStatusGroup(status)) {
    case "running":
      return "success"
    case "failed":
      return "destructive"
    case "busy":
      return status === "deleting" || status === "pending_deletion"
        ? "destructive"
        : "warning"
    default:
      return "secondary"
  }
}

/** Human label for a status, e.g. `pending_deletion` → "Pending deletion". */
export function formatInstanceStatus(status: InstanceStatusEnum) {
  const label = status.replaceAll("_", " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}
