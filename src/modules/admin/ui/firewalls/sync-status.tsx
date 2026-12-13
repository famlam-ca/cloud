"use client"

import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { plural } from "@/helpers/plural"
import type { FirewallSyncStatus } from "@/modules/instances/ui/firewall/sync-status-badge"

import { timeAgo } from "../../helpers/format"

export const SYNC_STATUS_OPTIONS: {
  label: string
  value: FirewallSyncStatus
}[] = [
  { label: "Applied", value: "synced" },
  { label: "Syncing", value: "pending" },
  { label: "Failed", value: "failed" },
]

export function syncRefetchInterval(
  statuses: readonly FirewallSyncStatus[] | undefined,
  idle: number | false = 60_000,
) {
  return statuses?.includes("pending") ? 2000 : idle
}

export function SyncStatusCell({
  error,
  status,
  syncedAt,
}: {
  error: string | null
  status: FirewallSyncStatus
  syncedAt: Date | null
}) {
  if (status === "pending") {
    return (
      <Badge variant="warning">
        <span className="size-1.5 animate-pulse rounded-full bg-yellow-600 dark:bg-yellow-500" />
        Syncing…
      </Badge>
    )
  }

  if (status === "failed") {
    return (
      <div className="flex min-w-0 flex-col items-start gap-1">
        <Badge variant="destructive">
          <span className="size-1.5 rounded-full bg-destructive" />
          Sync failed
        </Badge>
        {error ? (
          <p
            className="max-w-56 truncate text-xs text-muted-foreground"
            title={error}
          >
            {error}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div className="text-sm">
      <span className="flex items-center gap-1.5">
        <span className="size-1.5 rounded-full bg-green-600 dark:bg-green-500" />
        Applied
      </span>
      {syncedAt ? (
        <p className="text-xs text-muted-foreground">{timeAgo(syncedAt)}</p>
      ) : null}
    </div>
  )
}

export function RowSyncButton({
  label,
  onClick,
  pending,
  status,
}: {
  label: string
  onClick: () => void
  pending: boolean
  status: FirewallSyncStatus
}) {
  if (status === "pending") return null

  if (status === "failed") {
    return (
      <Button
        aria-label={`Retry sync of ${label}`}
        disabled={pending}
        onClick={onClick}
        size="xs"
        variant="outline"
      >
        {pending ? <Spinner /> : <IconRefresh />}
        {pending ? "Retrying…" : "Retry"}
      </Button>
    )
  }

  return (
    <Button
      aria-label={`Sync ${label} now`}
      disabled={pending}
      onClick={onClick}
      size="icon-xs"
      title="Push the rules to Proxmox again"
      variant="ghost"
    >
      {pending ? (
        <Spinner />
      ) : (
        <IconRefresh className="text-muted-foreground" />
      )}
    </Button>
  )
}

export function SyncNowButton({
  onClick,
  pending,
  status,
}: {
  onClick: () => void
  pending: boolean
  status: FirewallSyncStatus
}) {
  if (status === "pending") return null

  return (
    <Button
      disabled={pending}
      onClick={onClick}
      size="sm"
      variant={status === "failed" ? "default" : "outline"}
    >
      {pending ? <Spinner /> : <IconRefresh />}
      {pending ? "Queuing…" : status === "failed" ? "Retry sync" : "Sync now"}
    </Button>
  )
}

export function FailedSyncAlert({
  count,
  error,
  noun,
  onRetry,
  pending,
}: {
  count: number
  error: string | null
  noun: string
  onRetry: () => void
  pending: boolean
}) {
  if (count === 0 && !error) return null

  return (
    <Alert variant="destructive">
      <IconAlertTriangle />
      <AlertTitle>
        {count > 0
          ? `${plural(count, noun)} failed to sync`
          : "Some syncs could not be queued"}
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <div>
          Proxmox may not be enforcing what{" "}
          {count === 1 ? "its organization" : "their organizations"} configured.
          Each row shows the error; retry once the cause is fixed.
        </div>
        {error ? (
          <div className="text-destructive">Couldn&apos;t retry: {error}</div>
        ) : null}
        {count > 0 ? (
          <Button
            disabled={pending}
            onClick={onRetry}
            size="sm"
            variant="outline"
          >
            {pending ? <Spinner /> : <IconRefresh />}
            {pending
              ? "Retrying…"
              : count === 1
                ? "Retry"
                : `Retry all ${count}`}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
