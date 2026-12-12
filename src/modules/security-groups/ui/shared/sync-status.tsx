"use client"

import { api } from "@/lib/api/client"
import {
  FirewallSyncStatusBadge,
  pendingSyncRefetchInterval,
} from "@/modules/instances/ui/firewall/sync-status-badge"

/**
 * Whether the group's rules have reached Proxmox, polling while a sync is
 * pending. Retry is offered to members who can edit the group.
 */
export function SecurityGroupSyncStatus({
  canRetry,
  securityGroupId,
}: {
  canRetry: boolean
  securityGroupId: string
}) {
  const utils = api.useUtils()

  const [group] = api.securityGroup.get.useSuspenseQuery(
    { id: securityGroupId },
    {
      refetchInterval: (query) =>
        pendingSyncRefetchInterval(query.state.data?.syncStatus),
    },
  )

  const retry = api.securityGroup.retrySync.useMutation({
    onSettled() {
      void utils.securityGroup.get.invalidate({ id: securityGroupId })
    },
  })

  return (
    <div className="flex flex-col items-start gap-1">
      <FirewallSyncStatusBadge
        onRetry={
          canRetry ? () => retry.mutate({ id: securityGroupId }) : undefined
        }
        retrying={retry.isPending}
        status={group.syncStatus}
      />
      {group.syncStatus === "failed" && group.syncError && (
        <p className="text-muted-foreground text-xs">{group.syncError}</p>
      )}
      {retry.error && (
        <p className="text-destructive text-xs" role="alert">
          Couldn&apos;t retry: {retry.error.message}
        </p>
      )}
    </div>
  )
}
