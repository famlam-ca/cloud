"use client"

import { IconAlertTriangle, IconWall } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { useInvalidateFirewalls } from "../../hooks/use-invalidate-firewalls"
import { AdminDataTable } from "../shared/data-table"
import {
  FailedSyncAlert,
  RowSyncButton,
  SYNC_STATUS_OPTIONS,
  SyncStatusCell,
  syncRefetchInterval,
} from "./sync-status"

type Row = inferRouterOutputs<AppRouter>["admin"]["firewall"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

const VISIBLE_GROUPS = 2

function InstanceSyncAction({
  onError,
  row,
}: {
  onError: (message: string | null) => void
  row: Row
}) {
  const invalidate = useInvalidateFirewalls()
  const sync = api.admin.instance.retryFirewallSync.useMutation({
    onError: (error) => onError(`${row.hostname}: ${error.message}`),
    onMutate: () => onError(null),
    onSuccess: invalidate,
  })

  return (
    <RowSyncButton
      label={row.hostname}
      onClick={() => sync.mutate({ id: row.id })}
      pending={sync.isPending}
      status={row.firewallSyncStatus}
    />
  )
}

function SecurityGroupBadges({ groups }: { groups: Row["securityGroups"] }) {
  if (groups.length === 0) {
    return <span className="text-sm text-muted-foreground">—</span>
  }

  const hidden = groups.slice(VISIBLE_GROUPS)

  return (
    <div className="flex max-w-64 flex-wrap gap-1">
      {groups.slice(0, VISIBLE_GROUPS).map((group) => (
        <Badge
          className="max-w-40"
          key={group.id}
          render={
            <Link
              href={`/admin/firewalls/security-groups/${group.id}` as Route}
              title={
                group.syncStatus === "synced"
                  ? group.name
                  : `${group.name} (${group.syncStatus === "failed" ? "sync failed" : "syncing"})`
              }
            />
          }
          variant={
            group.syncStatus === "failed"
              ? "destructive"
              : group.syncStatus === "pending"
                ? "warning"
                : "outline"
          }
        >
          <span className="truncate">{group.name}</span>
        </Badge>
      ))}
      {hidden.length > 0 ? (
        <Badge title={hidden.map((g) => g.name).join(", ")} variant="secondary">
          +{hidden.length}
        </Badge>
      ) : null}
    </div>
  )
}

function buildColumns(onRowError: (message: string | null) => void) {
  return columnHelper.columns([
    columnHelper.accessor("hostname", {
      cell: ({ row }) => (
        <div className="min-w-0">
          <Link
            className="font-medium hover:underline"
            href={`/admin/firewalls/${row.original.id}` as Route}
          >
            {row.original.hostname}
          </Link>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">
              {row.original.ipAddress ?? "no address"}
            </span>{" "}
            · VM {row.original.pveVmid}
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
          className="text-sm hover:underline"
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
    columnHelper.accessor((row) => row.rules.total, {
      cell: ({ row }) => {
        const { disabled, total } = row.original.rules
        return total === 0 ? (
          <span className="text-sm text-muted-foreground">None</span>
        ) : (
          <span className="text-sm whitespace-nowrap">
            {plural(total, "rule")}
            {disabled > 0 ? (
              <span className="text-muted-foreground"> · {disabled} off</span>
            ) : null}
          </span>
        )
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Own rules" />
      ),
      id: "rules",
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <SecurityGroupBadges groups={row.original.securityGroups} />
      ),
      header: () => <div>Security groups</div>,
      id: "securityGroups",
    }),
    columnHelper.display({
      cell: ({ row }) =>
        row.original.internetAccess ? (
          <span className="text-sm text-muted-foreground">Allowed</span>
        ) : (
          <Badge variant="secondary">Blocked</Badge>
        ),
      header: () => <div>Internet</div>,
      id: "internet",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <SyncStatusCell
          error={row.original.firewallSyncError}
          status={row.original.firewallSyncStatus}
          syncedAt={row.original.firewallSyncedAt}
        />
      ),
      header: () => <div>Sync</div>,
      id: "sync",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex justify-end">
          <InstanceSyncAction onError={onRowError} row={row.original} />
        </div>
      ),
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

export function AdminInstanceFirewallList() {
  const router = useRouter()
  const invalidate = useInvalidateFirewalls()
  const [rowError, setRowError] = React.useState<string | null>(null)

  const [instances] = api.admin.firewall.list.useSuspenseQuery(undefined, {
    refetchInterval: (query) =>
      syncRefetchInterval(
        query.state.data?.map((row) => row.firewallSyncStatus),
      ),
  })

  const retryFailed = api.admin.firewall.retryFailed.useMutation({
    // A partial failure still queued some, so refresh either way.
    onSettled: invalidate,
  })

  const columns = React.useMemo(() => buildColumns(setRowError), [])

  const failedCount = instances.filter(
    (row) => row.firewallSyncStatus === "failed",
  ).length

  const organizations = React.useMemo(
    () =>
      [
        ...new Map(
          instances.map((row) => [row.organization.id, row.organization.name]),
        ).entries(),
      ]
        .map(([value, label]) => ({ label, value }))
        .toSorted((a, b) => a.label.localeCompare(b.label)),
    [instances],
  )

  return (
    <div className="flex flex-col gap-4">
      <FailedSyncAlert
        count={failedCount}
        error={retryFailed.error?.message ?? null}
        noun="instance firewall"
        onRetry={() => retryFailed.mutate()}
        pending={retryFailed.isPending}
      />
      {rowError ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>Couldn&apos;t queue the sync</AlertTitle>
          <AlertDescription>{rowError}</AlertDescription>
        </Alert>
      ) : null}
      <AdminDataTable
        columnClassName={{
          actions: "w-20",
          internet: "hidden xl:table-cell",
          organization: "hidden md:table-cell",
          rules: "hidden sm:table-cell",
          securityGroups: "hidden lg:table-cell",
        }}
        columns={columns}
        data={instances}
        empty={{
          description:
            "Every live instance has a firewall. They show up here once organizations create instances.",
          icon: IconWall,
          title: "No instance firewalls",
        }}
        filters={[
          {
            id: "organization",
            label: "Organizations",
            options: organizations,
            predicate: (row, value) => row.organization.id === value,
          },
          {
            id: "sync",
            label: "Sync states",
            options: SYNC_STATUS_OPTIONS,
            predicate: (row, value) => row.firewallSyncStatus === value,
          },
          {
            id: "source",
            label: "Rule sources",
            options: [
              { label: "Own rules", value: "own" },
              { label: "Security groups", value: "groups" },
              { label: "Platform rules only", value: "platform" },
            ],
            predicate: (row, value) =>
              value === "own"
                ? row.rules.total > 0
                : value === "groups"
                  ? row.securityGroups.length > 0
                  : row.rules.total === 0 && row.securityGroups.length === 0,
          },
        ]}
        getRowId={(row) => row.id}
        noun="firewall"
        onRowClick={(row) => router.push(`/admin/firewalls/${row.id}` as Route)}
        search={{
          placeholder: "Search hostname, IP, group…",
          text: (row) => [
            row.hostname,
            row.ipAddress,
            String(row.pveVmid),
            row.organization.name,
            ...row.securityGroups.map((g) => g.name),
          ],
        }}
      />
    </div>
  )
}
