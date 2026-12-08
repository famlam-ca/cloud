import type { InstanceStatusEnum } from "@/modules/instances/schemas/instance"

// Mirrors `instanceStatusEnum`; kept here so client components do not pull the
// Drizzle schema into the browser bundle.
export const INSTANCE_STATUSES: InstanceStatusEnum[] = [
  "queued",
  "provisioning",
  "starting",
  "running",
  "stopping",
  "stopped",
  "restarting",
  "pending_deletion",
  "deleting",
  "deleted",
  "failed",
]
