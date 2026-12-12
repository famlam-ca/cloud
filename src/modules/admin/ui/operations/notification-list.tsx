"use client"

import {
  IconBell,
  IconClockX,
  IconDots,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api/client"
import type {
  NotificationSource,
  NotificationType,
} from "@/modules/notifications/schemas/notification"
import { notificationRegistry } from "@/modules/notifications/schemas/notification"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import type { NotificationValues } from "./notification-form"
import { NotificationFormDialog, toLocalInput } from "./notification-form"

type Row =
  inferRouterOutputs<AppRouter>["admin"]["notification"]["list"][number]

function stateOf(row: Row): "scheduled" | "live" | "expired" {
  const now = Date.now()
  if (row.expiresAt && row.expiresAt.getTime() <= now) return "expired"
  if (row.publishedAt.getTime() > now) return "scheduled"
  return "live"
}

/** Unknown types (e.g. removed from the registry) count as user notifications. */
function sourceOf(row: Row): NotificationSource {
  return notificationRegistry[row.type as NotificationType]?.source ?? "user"
}

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function buildColumns(actions: {
  onDelete: (row: Row) => void
  onEdit: (row: Row) => void
  onExpire: (row: Row) => void
}) {
  return columnHelper.columns([
    columnHelper.accessor("title", {
      cell: ({ row }) => {
        const TypeIcon =
          notificationRegistry[row.original.type as NotificationType]?.icon ??
          IconBell
        return (
          <div className="flex items-start gap-3">
            <TypeIcon className="stroke-primary mt-0.5 size-5 shrink-0" />
            <div>
              <p className="truncate font-medium">{row.original.title}</p>
              <p className="text-muted-foreground truncate max-w-sm text-xs">
                {row.original.body ?? row.original.type}
              </p>
            </div>
          </div>
        )
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Notification" />
      ),
      sortFn: "text",
    }),
    columnHelper.accessor("severity", {
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.severity === "critical"
              ? "destructive"
              : row.original.severity === "warning"
                ? "warning"
                : "secondary"
          }
        >
          {row.original.severity}
        </Badge>
      ),
      header: () => <div>Severity</div>,
    }),
    columnHelper.display({
      cell: ({ row }) => {
        const state = stateOf(row.original)
        return (
          <Badge
            variant={
              state === "live"
                ? "success"
                : state === "scheduled"
                  ? "warning"
                  : "outline"
            }
          >
            {state}
          </Badge>
        )
      },
      header: () => <div>State</div>,
      id: "state",
    }),
    columnHelper.display({
      cell: ({ row }) =>
        row.original.recipient ? (
          <Link
            className="text-sm hover:underline"
            href={`/admin/users/${row.original.recipient.id}` as Route}
          >
            {row.original.recipient.name}
          </Link>
        ) : (
          <span className="text-sm">Everyone</span>
        ),
      header: () => <div>Audience</div>,
      id: "audience",
    }),
    columnHelper.accessor("readCount", {
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.readCount}</span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Reads" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.accessor("publishedAt", {
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm whitespace-nowrap">
          {timeAgo(row.original.publishedAt)}
        </span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Published" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => {
        const system = sourceOf(row.original) === "user"
        return (
          <div className="flex justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label="Notification actions"
                    size="icon"
                    variant="ghost"
                  />
                }
              >
                <IconDots className="text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                <DropdownMenuItem
                  disabled={system}
                  onClick={() => actions.onEdit(row.original)}
                >
                  <IconPencil />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={stateOf(row.original) === "expired"}
                  onClick={() => actions.onExpire(row.original)}
                >
                  <IconClockX />
                  Expire now
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => actions.onDelete(row.original)}
                  variant="destructive"
                >
                  <IconTrash />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      },
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

function toFormValues(row: Row): NotificationValues & { id: string } {
  const meta = (row.metadata ?? {}) as { endsAt?: string; startsAt?: string }
  return {
    body: row.body ?? "",
    endsAt: toLocalInput(meta.endsAt),
    expiresAt: toLocalInput(row.expiresAt),
    href: row.href ?? "",
    id: row.id,
    publishedAt: toLocalInput(row.publishedAt),
    severity: row.severity,
    startsAt: toLocalInput(meta.startsAt),
    title: row.title,
    type: row.type as NotificationValues["type"],
    userId: row.recipient?.id ?? "__everyone__",
  }
}

export function NewNotificationButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <IconPlus />
        New notification
      </Button>
      <NotificationFormDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

export function AdminNotificationList() {
  const utils = api.useUtils()
  const [notifications] = api.admin.notification.list.useSuspenseQuery()
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [expiring, setExpiring] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const refresh = () =>
    Promise.all([
      utils.admin.notification.invalidate(),
      utils.admin.overview.invalidate(),
      utils.notification.invalidate(),
    ])

  const expire = api.admin.notification.expire.useMutation({
    async onSuccess() {
      setExpiring(null)
      await refresh()
    },
  })
  const remove = api.admin.notification.delete.useMutation({
    async onSuccess() {
      setDeleting(null)
      await refresh()
    },
  })

  const columns = React.useMemo(
    () =>
      buildColumns({
        onDelete: setDeleting,
        onEdit: setEditing,
        onExpire: setExpiring,
      }),
    [],
  )
  const editingValues = React.useMemo(
    () => (editing ? toFormValues(editing) : undefined),
    [editing],
  )

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-12",
          audience: "hidden md:table-cell",
          publishedAt: "hidden lg:table-cell",
          readCount: "hidden xl:table-cell",
          severity: "hidden sm:table-cell",
        }}
        columns={columns}
        data={notifications}
        empty={{
          description:
            "Announce maintenance, releases or security news to everyone.",
          icon: IconBell,
          title: "No notifications",
        }}
        filters={[
          {
            defaultValue: "platform",
            id: "source",
            label: "Sources",
            options: [
              { label: "Platform", value: "platform" },
              { label: "User", value: "user" },
            ],
            predicate: (row, value) => sourceOf(row) === value,
          },
          {
            id: "state",
            label: "States",
            options: [
              { label: "Live", value: "live" },
              { label: "Scheduled", value: "scheduled" },
              { label: "Expired", value: "expired" },
            ],
            predicate: (row, value) => stateOf(row) === value,
          },
          {
            id: "type",
            label: "Types",
            options: Object.keys(notificationRegistry).map((t) => ({
              label: t,
              value: t,
            })),
            predicate: (row, value) => row.type === value,
          },
        ]}
        getRowId={(row) => row.id}
        noun="notification"
        search={{
          placeholder: "Search title or message…",
          text: (row) => [row.title, row.body, row.recipient?.name ?? null],
        }}
      />
      <NotificationFormDialog
        notification={editingValues}
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
      />
      <ConfirmDialog
        confirmLabel="Expire now"
        description="It disappears from everyone's bell and banner. You can still edit it later to bring it back."
        onConfirm={() => expiring && expire.mutate({ id: expiring.id })}
        onOpenChange={(open) => {
          if (open) return
          setExpiring(null)
          expire.reset()
        }}
        open={!!expiring}
        pending={expire.isPending}
        title={`Expire "${expiring?.title ?? ""}"?`}
      >
        {expire.error ? (
          <Alert variant="destructive">
            <AlertDescription>{expire.error.message}</AlertDescription>
          </Alert>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        confirmLabel="Delete"
        description="The notification and every read receipt are removed."
        destructive
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
        onOpenChange={(open) => {
          if (open) return
          setDeleting(null)
          remove.reset()
        }}
        open={!!deleting}
        pending={remove.isPending}
        title={`Delete "${deleting?.title ?? ""}"?`}
      >
        {remove.error ? (
          <Alert variant="destructive">
            <AlertDescription>{remove.error.message}</AlertDescription>
          </Alert>
        ) : null}
      </ConfirmDialog>
    </>
  )
}
