"use client"

import { IconDatabaseOff } from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { api } from "@/lib/api/client"
import { backupActivity } from "@/modules/instances/helpers/backup"
import type { InstanceBackupOverview } from "@/modules/instances/schemas/backup"

import { BackupList } from "./list"
import { BackupSchedule } from "./schedule"

const PENDING_POLL_INTERVAL_MS = 4000

export function InstanceBackups({ instanceId }: { instanceId: string }) {
  const [instance] = api.instance.get.useSuspenseQuery({ id: instanceId })
  const [overview] = api.instanceBackup.overview.useSuspenseQuery(
    { instanceId },
    {
      // Only poll while something is happening, so an idle tab costs nothing.
      refetchInterval: (query) =>
        query.state.data && backupActivity(query.state.data) !== "idle"
          ? PENDING_POLL_INTERVAL_MS
          : false,
    },
  )

  useBackupFinished(instanceId, overview)

  if (!overview.configured && !overview.enabled) {
    return (
      <Empty className="bg-card ring-foreground/10 ring-1">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IconDatabaseOff />
          </EmptyMedia>
          <EmptyTitle>Backups are not available</EmptyTitle>
          <EmptyDescription>
            This platform has no backup storage set up yet. Please contact
            support if you need backups for this instance.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <BackupSchedule instanceId={instanceId} overview={overview} />
      <BackupList
        instanceId={instanceId}
        instanceStatus={instance.status}
        overview={overview}
      />
    </div>
  )
}

/**
 * When a backup this page was watching finishes, reload the list and tell the
 * user how it went. Skipped runs (the worker found nothing to do) leave
 * `lastRunAt` unchanged and stay quiet.
 */
function useBackupFinished(
  instanceId: string,
  overview: InstanceBackupOverview,
) {
  const utils = api.useUtils()
  const previous = React.useRef(overview)

  React.useEffect(() => {
    const before = previous.current
    previous.current = overview

    const wasBusy = backupActivity(before) !== "idle"
    const isIdle = backupActivity(overview) === "idle"
    if (!wasBusy || !isIdle) return

    void utils.instanceBackup.list.invalidate({ instanceId })
    void utils.instance.get.invalidate({ id: instanceId })
    void utils.activity.list.invalidate({ instanceId, scope: "instance" })

    const ranAgain =
      overview.lastRunAt?.getTime() !== before.lastRunAt?.getTime()
    if (!ranAgain) return

    if (overview.lastStatus === "failed") {
      toast.error("Backup failed", {
        description: overview.lastError ?? undefined,
      })
    } else if (overview.lastStatus === "completed") {
      toast.success("Backup finished")
    }
  }, [instanceId, overview, utils])
}
