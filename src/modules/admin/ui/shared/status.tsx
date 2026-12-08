import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import {
  getInstanceStatusAnimation,
  getInstanceStatusColor,
} from "@/modules/instances/helpers/status"
import type { InstanceStatusEnum } from "@/modules/instances/schemas/instance"

export function InstanceStatus({ status }: { status: InstanceStatusEnum }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm whitespace-nowrap capitalize">
      <span
        className={cn(
          "size-2 rounded-full",
          getInstanceStatusColor(status),
          getInstanceStatusAnimation(status),
        )}
      />
      {status.replace("_", " ")}
    </span>
  )
}

export function CatalogStatus({
  status,
}: {
  status: "active" | "inactive" | "deprecated"
}) {
  return (
    <Badge
      variant={
        status === "active"
          ? "success"
          : status === "inactive"
            ? "warning"
            : "destructive"
      }
    >
      {status}
    </Badge>
  )
}

export function HealthDot({ ok }: { ok: boolean }) {
  return (
    <span
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        ok ? "bg-green-500" : "bg-destructive",
      )}
    />
  )
}
