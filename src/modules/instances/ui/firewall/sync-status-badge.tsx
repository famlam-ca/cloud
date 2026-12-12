"use client"

import { RotateCcwIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { firewallSyncStatusEnum } from "@/server/db/schema"

export type FirewallSyncStatus =
  (typeof firewallSyncStatusEnum.enumValues)[number]

/**
 * Whether firewall rules have reached Proxmox. `onRetry` is only
 * offered when the sync failed; leave it out for users who can not retry.
 */
export function FirewallSyncStatusBadge({
  onRetry,
  retrying,
  status,
}: {
  onRetry?: () => void
  retrying?: boolean
  status: FirewallSyncStatus
}) {
  if (status === "synced") {
    return (
      <Badge variant="success">
        <span className="size-1.5 rounded-full bg-green-600 dark:bg-green-500" />
        Fully applied
      </Badge>
    )
  }

  if (status === "pending") {
    return (
      <Badge variant="warning">
        <span className="size-1.5 animate-pulse rounded-full bg-yellow-600 dark:bg-yellow-500" />
        Syncing…
      </Badge>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <Badge variant="destructive">
        <span className="bg-destructive size-1.5 rounded-full" />
        Sync failed
      </Badge>
      {onRetry && (
        <Button
          disabled={retrying}
          onClick={onRetry}
          size="sm"
          variant="outline"
        >
          <RotateCcwIcon className="size-3.5" />
          Retry
        </Button>
      )}
    </div>
  )
}

/** Poll while a sync is pending, so the badge settles on its own. */
export function pendingSyncRefetchInterval(
  status: FirewallSyncStatus | undefined,
) {
  return status === "pending" ? 1500 : false
}
