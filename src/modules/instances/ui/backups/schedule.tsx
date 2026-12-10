"use client"

import type { Icon } from "@tabler/icons-react"
import {
  IconAlertTriangle,
  IconCalendarRepeat,
  IconClockHour4,
  IconHistory,
  IconInfoCircle,
  IconStack2,
} from "@tabler/icons-react"
import { format, formatDistanceToNow } from "date-fns"
import type * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { plural } from "@/helpers/plural"
import { backupActivity } from "@/modules/instances/helpers/backup"
import { useSetBackupEnabled } from "@/modules/instances/hooks/use-set-backup-enabled"
import type { InstanceBackupOverview } from "@/modules/instances/schemas/backup"

import { LocalTime } from "./local-time"

export function BackupSchedule({
  instanceId,
  overview,
}: {
  instanceId: string
  overview: InstanceBackupOverview
}) {
  const setEnabled = useSetBackupEnabled()
  const activity = backupActivity(overview)

  // The platform can stop organizations from turning backups on, but never
  // from turning them off.
  const blockedFromEnabling = !overview.enabled && !overview.canEnable

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
            <IconCalendarRepeat className="size-5" />
          </span>
          <div className="flex-1">
            <span className="font-heading block text-base font-semibold">
              Automatic backups
            </span>
            <span className="text-muted-foreground block text-sm text-pretty">
              {overview.enabled
                ? "A full copy of the disk is taken every night. The instance keeps running while it happens."
                : "Keep a nightly copy of this instance's whole disk."}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2 pt-1">
            {setEnabled.isPending && <Spinner />}
            <Switch
              checked={overview.enabled}
              disabled={setEnabled.isPending || blockedFromEnabling}
              onCheckedChange={(enabled) =>
                setEnabled.mutate({ enabled, id: instanceId })
              }
            />
          </div>
        </div>

        {blockedFromEnabling && (
          <Alert variant="info">
            <IconInfoCircle />
            <AlertDescription>
              Turning on backups is currently disabled for this platform.
              Existing backups stay available below.
            </AlertDescription>
          </Alert>
        )}

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ScheduleFact
            hint={
              overview.enabled && overview.nextRunAt ? (
                <LocalTime
                  date={overview.nextRunAt}
                  render={(d) =>
                    `Next run ${formatDistanceToNow(d, { addSuffix: true })}`
                  }
                  title={(d) => format(d, "PPpp")}
                />
              ) : overview.enabled ? (
                "Setting up the schedule"
              ) : (
                "No new backups are taken"
              )
            }
            icon={IconClockHour4}
            label="Schedule"
          >
            {overview.enabled && overview.nextRunAt ? (
              <LocalTime
                date={overview.nextRunAt}
                render={(d) => `Daily at ${format(d, "p")}`}
              />
            ) : overview.enabled ? (
              "Daily"
            ) : (
              "Off"
            )}
          </ScheduleFact>
          <ScheduleFact
            hint="Older backups are removed automatically"
            icon={IconStack2}
            label="Retention"
          >
            Latest {plural(overview.keepLast, "backup")}
          </ScheduleFact>
          <LastBackupFact activity={activity} overview={overview} />
        </dl>

        {activity === "idle" &&
          overview.lastStatus === "failed" &&
          overview.lastError && (
            <Alert variant="destructive">
              <IconAlertTriangle />
              <AlertTitle>The last backup failed</AlertTitle>
              <AlertDescription className="font-mono text-xs wrap-break-word">
                {overview.lastError}
              </AlertDescription>
            </Alert>
          )}
      </CardContent>
    </Card>
  )
}

function LastBackupFact({
  activity,
  overview,
}: {
  activity: ReturnType<typeof backupActivity>
  overview: InstanceBackupOverview
}) {
  if (activity !== "idle") {
    return (
      <ScheduleFact
        hint={
          activity === "running"
            ? "This can take a few minutes"
            : "Waiting for other backups to finish"
        }
        icon={IconHistory}
        label="Last backup"
      >
        <span className="flex items-center gap-2">
          <Spinner className="text-primary" />
          {activity === "running" ? "In progress" : "Queued"}
        </span>
      </ScheduleFact>
    )
  }

  if (!overview.lastRunAt) {
    return (
      <ScheduleFact
        hint="No backup has run yet"
        icon={IconHistory}
        label="Last backup"
      >
        Never
      </ScheduleFact>
    )
  }

  const failed = overview.lastStatus === "failed"

  return (
    <ScheduleFact
      hint={
        <LocalTime date={overview.lastRunAt} render={(d) => format(d, "PPp")} />
      }
      icon={IconHistory}
      label="Last backup"
    >
      <span className="flex flex-wrap items-center gap-2">
        <LocalTime
          date={overview.lastRunAt}
          render={(d) => formatDistanceToNow(d, { addSuffix: true })}
        />
        <Badge variant={failed ? "destructive" : "success"}>
          {failed ? "Failed" : "Succeeded"}
        </Badge>
      </span>
    </ScheduleFact>
  )
}

function ScheduleFact({
  children,
  hint,
  icon: FactIcon,
  label,
}: {
  children: React.ReactNode
  hint: React.ReactNode
  icon: Icon
  label: string
}) {
  return (
    <div className="bg-muted/40 ring-foreground/5 flex flex-col gap-1 rounded-lg p-3 ring-1">
      <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <FactIcon className="size-3.5" />
        {label}
      </dt>
      <dd className="font-medium">{children}</dd>
      <dd className="text-muted-foreground text-xs">{hint}</dd>
    </div>
  )
}
