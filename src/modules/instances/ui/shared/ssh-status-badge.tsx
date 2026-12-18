"use client"

import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { useSshStatus } from "@/modules/instances/hooks/use-ssh-status"
import type { Instance } from "@/modules/instances/schemas/instance"

const BADGES = {
  ready: {
    dot: "bg-green-600 dark:bg-green-500",
    text: "SSH ready",
    variant: "success",
  },
  starting: {
    dot: "animate-pulse bg-yellow-600 dark:bg-yellow-500",
    text: "Waiting for SSH…",
    variant: "warning",
  },
  unknown: {
    dot: "bg-muted-foreground",
    text: "SSH status unknown",
    variant: "secondary",
  },
  unresponsive: {
    dot: "bg-destructive",
    text: "SSH not responding",
    variant: "destructive",
  },
} as const

/**
 * Whether an instance accepts SSH connections. Shows nothing while the
 * instance is not running.
 */
export function SshStatusBadge({
  instance,
}: {
  instance: Pick<Instance, "id" | "status">
}) {
  const { data, isError } = useSshStatus(instance)

  if (instance.status !== "running") return null
  if (!data && !isError) return <Skeleton className="h-4 w-20 rounded-xl" />

  const status = isError || !data ? "unknown" : data.status
  if (status === "offline") return null

  const { dot, text, variant } = BADGES[status]

  return (
    <Badge variant={variant}>
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {text}
    </Badge>
  )
}
