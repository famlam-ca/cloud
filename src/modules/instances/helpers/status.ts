import type { InstanceStatusEnum } from "@/modules/instances/schemas/instance"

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
  switch (status) {
    case "queued":
    case "provisioning":
    case "restarting":
    case "starting":
    case "stopping":
    case "pending_deletion":
    case "deleting":
      return "animate-pulse"
    default:
      return ""
  }
}

/** Human label for a status, e.g. `pending_deletion` → "Pending deletion". */
export function formatInstanceStatus(status: InstanceStatusEnum) {
  const label = status.replaceAll("_", " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}
