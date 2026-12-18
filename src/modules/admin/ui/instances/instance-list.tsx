"use client"

import { IconServer2 } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { formatMemory, timeAgo } from "../../helpers/format"
import { useInstanceJobs } from "../../hooks/use-instance-jobs"
import { INSTANCE_STATUSES } from "../shared/constants"
import { AdminDataTable } from "../shared/data-table"
import { InstanceStatus } from "../shared/status"
import { InstanceActionsMenu } from "./instance-actions"
import type { InstanceJob } from "./instance-jobs"
import { InstanceJobLines, InstanceJobsError } from "./instance-jobs"

type Row =
  inferRouterOutputs<AppRouter>["admin"]["instance"]["list"][number] & {
    jobs: InstanceJob[]
  }

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

const columns = columnHelper.columns([
  columnHelper.accessor("hostname", {
    cell: ({ row }) => (
      <div className="max-w-32 wrap-anywhere whitespace-normal sm:max-w-none sm:whitespace-nowrap">
        <Link
          className="font-medium hover:underline"
          href={`/admin/instances/${row.original.id}` as Route}
        >
          {row.original.hostname}
        </Link>
        <p className="text-xs text-muted-foreground">
          VM {row.original.pveVmid} · {row.original.pveNode}
        </p>
      </div>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Instance" />
    ),
    sortFn: "text",
  }),
  columnHelper.accessor((row) => row.organization.name, {
    cell: ({ row }) => (
      <Link
        className="hover:underline"
        href={`/admin/orgs/${row.original.organization.id}` as Route}
      >
        {row.original.organization.name}
      </Link>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Organization" />
    ),
    id: "organization",
    sortFn: "text",
  }),
  columnHelper.accessor("status", {
    cell: ({ row }) => (
      <>
        <InstanceStatus status={row.original.status} />
        <InstanceJobLines
          hostname={row.original.hostname}
          jobs={row.original.jobs}
        />
      </>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    sortFn: "text",
  }),
  columnHelper.display({
    cell: ({ row }) => (
      <div className="text-sm">
        <p>{row.original.plan?.name ?? "—"}</p>
        <p className="text-xs text-muted-foreground">
          {row.original.cores} vCPU · {formatMemory(row.original.memory)} ·{" "}
          {row.original.disk} GB
        </p>
      </div>
    ),
    header: () => <div>Size</div>,
    id: "size",
  }),
  columnHelper.accessor("ipAddress", {
    cell: ({ row }) => (
      <span className="font-mono text-xs">{row.original.ipAddress ?? "—"}</span>
    ),
    header: () => <div>IP</div>,
  }),
  columnHelper.display({
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        {row.original.backupEnabled ? (
          <Badge
            variant={
              row.original.backupLastStatus === "failed"
                ? "destructive"
                : "outline"
            }
          >
            Backups
          </Badge>
        ) : null}
        {row.original.firewallSyncStatus !== "synced" ? (
          <Badge
            variant={
              row.original.firewallSyncStatus === "failed"
                ? "destructive"
                : "warning"
            }
          >
            FW {row.original.firewallSyncStatus}
          </Badge>
        ) : null}
        {!row.original.internetAccess ? (
          <Badge variant="secondary">No internet</Badge>
        ) : null}
      </div>
    ),
    header: () => <div>Flags</div>,
    id: "flags",
  }),
  columnHelper.accessor("createdAt", {
    cell: ({ row }) => (
      <span className="text-sm whitespace-nowrap text-muted-foreground">
        {timeAgo(row.original.createdAt)}
      </span>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Created" />
    ),
    sortFn: "alphanumeric",
  }),
  columnHelper.display({
    cell: ({ row }) => (
      <div className="flex justify-end">
        <InstanceActionsMenu instance={row.original} />
      </div>
    ),
    header: () => <span className="sr-only">Actions</span>,
    id: "actions",
  }),
])

const COLUMN_CLASS = {
  actions: "w-12",
  createdAt: "hidden xl:table-cell",
  flags: "hidden lg:table-cell",
  ipAddress: "hidden md:table-cell",
  organization: "hidden sm:table-cell",
  size: "hidden lg:table-cell",
}

export function AdminInstanceList() {
  const router = useRouter()
  const [includeDeleted, setIncludeDeleted] = React.useState(false)
  const switchId = React.useId()

  const [instances] = api.admin.instance.list.useSuspenseQuery(
    { includeDeleted },
    {
      // Keep transitions moving without a manual refresh.
      refetchInterval: (query) =>
        query.state.data?.some((i) =>
          [
            "queued",
            "provisioning",
            "starting",
            "stopping",
            "restarting",
            "deleting",
          ].includes(i.status),
        )
          ? 5000
          : 60_000,
    },
  )

  const jobs = useInstanceJobs()
  const rows = React.useMemo(
    () =>
      instances.map((instance) => ({
        ...instance,
        jobs: jobs.data?.filter((job) => job.instanceId === instance.id) ?? [],
      })),
    [instances, jobs.data],
  )

  const organizations = React.useMemo(
    () =>
      [
        ...new Map(
          instances.map((i) => [i.organization.id, i.organization]),
        ).values(),
      ]
        .map((o) => ({ label: o.name, value: o.id }))
        .toSorted((a, b) => a.label.localeCompare(b.label)),
    [instances],
  )

  return (
    <div className="flex flex-col gap-4">
      {jobs.error ? (
        <InstanceJobsError
          message={jobs.error.message}
          onRetry={() => void jobs.refetch()}
        />
      ) : null}
      <AdminDataTable
        columnClassName={COLUMN_CLASS}
        columns={columns}
        data={rows}
        empty={{
          description: "Instances created in any organization show up here.",
          icon: IconServer2,
          title: "No instances",
        }}
        filters={[
          {
            id: "status",
            label: "Statuses",
            options: INSTANCE_STATUSES.map((s) => ({
              label: s.replace("_", " "),
              value: s,
            })),
            predicate: (row, value) => row.status === value,
          },
          {
            id: "organization",
            label: "Organizations",
            options: organizations,
            predicate: (row, value) => row.organization.id === value,
          },
          {
            id: "attention",
            label: "Flags",
            options: [
              { label: "Firewall not synced", value: "firewall" },
              { label: "Backup failed", value: "backup" },
              { label: "Backups enabled", value: "backups-on" },
            ],
            predicate: (row, value) =>
              value === "firewall"
                ? row.firewallSyncStatus !== "synced"
                : value === "backup"
                  ? row.backupLastStatus === "failed"
                  : row.backupEnabled,
          },
        ]}
        getRowId={(row) => row.id}
        noun="instance"
        onRowClick={(row) => router.push(`/admin/instances/${row.id}` as Route)}
        search={{
          placeholder: "Search hostname, IP, VMID…",
          text: (row) => [
            row.hostname,
            row.ipAddress,
            String(row.pveVmid),
            row.organization.name,
          ],
        }}
        toolbar={
          <div className="flex items-center gap-2">
            <Switch
              checked={includeDeleted}
              id={switchId}
              onCheckedChange={setIncludeDeleted}
              size="sm"
            />
            <Label className="text-sm font-normal" htmlFor={switchId}>
              Deleted
            </Label>
          </div>
        }
      />
    </div>
  )
}
