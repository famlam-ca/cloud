"use client"

import {
  IconArchive,
  IconCloudOff,
  IconDatabasePlus,
  IconLock,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react"
import { format, formatDistanceToNow } from "date-fns"
import * as React from "react"
import { toast } from "sonner"

import { Hint } from "@/components/hint"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import {
  backupActivity,
  backupNowBlocker,
  formatBackupSize,
} from "@/modules/instances/helpers/backup"
import type {
  InstanceBackup,
  InstanceBackupOverview,
} from "@/modules/instances/schemas/backup"

import { DeleteBackupDialog } from "./delete-dialog"
import { LocalTime } from "./local-time"
import { BackupRowsSkeleton } from "./skeleton"

export function BackupList({
  instanceId,
  instanceStatus,
  overview,
}: {
  instanceId: string
  instanceStatus: string
  overview: InstanceBackupOverview
}) {
  const list = api.instanceBackup.list.useQuery({ instanceId })
  const activity = backupActivity(overview)

  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleteTarget, setDeleteTarget] = React.useState<InstanceBackup | null>(
    null,
  )

  const items = list.data?.items ?? []
  const latestVolid = items[0]?.volid
  const totalSize = items.reduce((sum, b) => sum + b.size, 0)
  const atRetentionLimit = overview.enabled && items.length >= overview.keepLast

  return (
    <Card className="pb-0">
      <CardHeader>
        <CardTitle>Backups</CardTitle>
        <CardDescription>
          {list.data && items.length > 0
            ? `${plural(items.length, "backup")} · ${formatBackupSize(totalSize)} in total`
            : "Full-disk copies of this instance, newest first."}
        </CardDescription>
        <CardAction>
          <BackupNowButton
            blocker={backupNowBlocker(overview, instanceStatus)}
            instanceId={instanceId}
          />
        </CardAction>
      </CardHeader>

      {list.isPending ? (
        <div className="border-t">
          <BackupRowsSkeleton />
        </div>
      ) : list.isError ? (
        <Empty className="border-t">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IconCloudOff />
            </EmptyMedia>
            <EmptyTitle>Could not load backups</EmptyTitle>
            <EmptyDescription>{list.error.message}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              disabled={list.isFetching}
              onClick={() => void list.refetch()}
              size="sm"
              variant="outline"
            >
              {list.isFetching ? <Spinner /> : <IconRefresh />}
              Try again
            </Button>
          </EmptyContent>
        </Empty>
      ) : items.length === 0 && activity === "idle" ? (
        <NoBackups overview={overview} />
      ) : (
        <ul className="divide-y border-t">
          {activity !== "idle" && <PendingBackupRow activity={activity} />}
          {items.map((backup) => (
            <BackupRow
              backup={backup}
              isLatest={backup.volid === latestVolid}
              key={backup.volid}
              onDelete={() => {
                setDeleteTarget(backup)
                setDeleteOpen(true)
              }}
            />
          ))}
        </ul>
      )}

      {atRetentionLimit && (
        <CardFooter className="text-muted-foreground gap-2 py-3 text-xs">
          <IconArchive className="size-4 shrink-0" />
          <span>
            {`This instance keeps the latest ${plural(overview.keepLast, "backup")}. The oldest one is removed when the next backup finishes.`}
          </span>
        </CardFooter>
      )}

      <DeleteBackupDialog
        backup={deleteTarget}
        instanceId={instanceId}
        isLatest={deleteTarget?.volid === latestVolid}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
      />
    </Card>
  )
}

function BackupNowButton({
  blocker,
  instanceId,
}: {
  blocker: string | null
  instanceId: string
}) {
  const utils = api.useUtils()

  const create = api.instanceBackup.create.useMutation({
    onError(error) {
      toast.error("Failed to start backup", { description: error.message })
      void utils.instanceBackup.overview.invalidate({ instanceId })
    },
    onSuccess() {
      utils.instanceBackup.overview.setData({ instanceId }, (old) =>
        old ? { ...old, pending: "queued" } : old,
      )
      toast.success("Backup queued", {
        description: "It starts as soon as the backup worker is free.",
      })
      void utils.instanceBackup.overview.invalidate({ instanceId })
      void utils.activity.list.invalidate({ instanceId, scope: "instance" })
    },
  })

  const button = (
    <Button
      disabled={!!blocker || create.isPending}
      onClick={() => create.mutate({ instanceId })}
      size="sm"
    >
      {create.isPending ? <Spinner /> : <IconDatabasePlus />}
      Back up now
    </Button>
  )

  if (!blocker) return button

  // A disabled button gets no pointer events, so the tooltip sits on a wrapper.
  return (
    <Hint
      label={blocker}
      render={
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <span className="inline-flex" tabIndex={0}>
          {button}
        </span>
      }
    />
  )
}

function BackupRow({
  backup,
  isLatest,
  onDelete,
}: {
  backup: InstanceBackup
  isLatest: boolean
  onDelete: () => void
}) {
  const size = formatBackupSize(backup.size)

  return (
    <li className="flex items-center gap-3 px-(--card-spacing) py-3.5">
      <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
        <IconArchive className="size-4" />
      </span>
      <div className="flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <LocalTime
            className="font-medium"
            date={backup.createdAt}
            render={(d) => format(d, "PPp")}
          />
          {isLatest && <Badge variant="success">Latest</Badge>}
          {backup.protected && (
            <Badge variant="secondary">
              <IconLock />
              Protected
            </Badge>
          )}
        </div>
        <div className="text-muted-foreground text-xs">
          <LocalTime
            className="w-16"
            date={backup.createdAt}
            render={(d) => formatDistanceToNow(d, { addSuffix: true })}
          />
          <span className="sm:hidden"> · {size}</span>
        </div>
      </div>
      <span className="text-muted-foreground hidden text-sm tabular-nums sm:block">
        {size}
      </span>
      {backup.protected ? (
        <Hint
          label="Protected backups cannot be deleted"
          render={
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            <span className="inline-flex" tabIndex={0}>
              <Button
                aria-label="Delete backup"
                disabled
                size="icon-sm"
                variant="ghost"
              >
                <IconTrash />
              </Button>
            </span>
          }
        />
      ) : (
        <Hint
          label="Delete backup"
          render={
            <Button
              aria-label="Delete backup"
              className="text-muted-foreground hover:text-destructive"
              onClick={onDelete}
              size="icon-sm"
              variant="ghost"
            >
              <IconTrash />
            </Button>
          }
        />
      )}
    </li>
  )
}

function PendingBackupRow({ activity }: { activity: "queued" | "running" }) {
  return (
    <li
      aria-live="polite"
      className="bg-primary/5 flex items-center gap-3 px-(--card-spacing) py-3.5"
    >
      <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
        <Spinner />
      </span>
      <div className="flex-1">
        <p className="font-medium">
          {activity === "running" ? "Backing up…" : "Waiting to start…"}
        </p>
        <p className="text-muted-foreground text-xs">
          {activity === "running"
            ? "This can take a few minutes. The list updates when it finishes."
            : "Other backups are running first. This one starts right after."}
        </p>
      </div>
    </li>
  )
}

function NoBackups({ overview }: { overview: InstanceBackupOverview }) {
  return (
    <Empty className="border-t">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconArchive />
        </EmptyMedia>
        <EmptyTitle>No backups yet</EmptyTitle>
        <EmptyDescription>
          {overview.enabled ? (
            overview.nextRunAt ? (
              <>
                The first backup runs{" "}
                <LocalTime
                  date={overview.nextRunAt}
                  render={(d) => formatDistanceToNow(d, { addSuffix: true })}
                />
                . Use “Back up now” if you don&apos;t want to wait.
              </>
            ) : (
              "The first backup runs tonight. Use “Back up now” if you don't want to wait."
            )
          ) : (
            "Turn on automatic backups to keep nightly copies of this instance."
          )}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
