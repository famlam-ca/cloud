"use client"

import { IconAlertTriangle, IconShield } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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

type Row =
  inferRouterOutputs<AppRouter>["admin"]["securityGroup"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function GroupSyncAction({
  onError,
  row,
}: {
  onError: (message: string | null) => void
  row: Row
}) {
  const invalidate = useInvalidateFirewalls()
  const sync = api.admin.securityGroup.retrySync.useMutation({
    onError: (error) => onError(`${row.name}: ${error.message}`),
    onMutate: () => onError(null),
    onSuccess: invalidate,
  })

  return (
    <RowSyncButton
      label={row.name}
      onClick={() => sync.mutate({ id: row.id })}
      pending={sync.isPending}
      status={row.syncStatus}
    />
  )
}

function buildColumns(onRowError: (message: string | null) => void) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => (
        <div className="max-w-80 min-w-0">
          <Link
            className="font-medium hover:underline"
            href={
              `/admin/firewalls/security-groups/${row.original.id}` as Route
            }
          >
            {row.original.name}
          </Link>
          <p
            className="truncate text-xs text-muted-foreground"
            title={row.original.description ?? undefined}
          >
            {row.original.description || "No description"}
          </p>
        </div>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Security group" />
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
    columnHelper.accessor("ruleCount", {
      cell: ({ row }) =>
        row.original.ruleCount === 0 ? (
          <span className="text-sm text-muted-foreground">None</span>
        ) : (
          <span className="text-sm whitespace-nowrap">
            {plural(row.original.ruleCount, "rule")}
            {row.original.disabledRuleCount > 0 ? (
              <span className="text-muted-foreground">
                {" "}
                · {row.original.disabledRuleCount} off
              </span>
            ) : null}
          </span>
        ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Rules" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.accessor("attachedCount", {
      cell: ({ row }) =>
        row.original.attachedCount === 0 ? (
          <span className="text-sm text-muted-foreground">Not attached</span>
        ) : (
          <span className="text-sm whitespace-nowrap">
            {plural(row.original.attachedCount, "instance")}
          </span>
        ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Attached to" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <SyncStatusCell
          error={row.original.syncError}
          status={row.original.syncStatus}
          syncedAt={row.original.syncedAt}
        />
      ),
      header: () => <div>Sync</div>,
      id: "sync",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex justify-end">
          <GroupSyncAction onError={onRowError} row={row.original} />
        </div>
      ),
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

export function AdminSecurityGroupList() {
  const router = useRouter()
  const invalidate = useInvalidateFirewalls()
  const [rowError, setRowError] = React.useState<string | null>(null)

  const [groups] = api.admin.securityGroup.list.useSuspenseQuery(undefined, {
    refetchInterval: (query) =>
      syncRefetchInterval(query.state.data?.map((row) => row.syncStatus)),
  })

  const retryFailed = api.admin.securityGroup.retryFailed.useMutation({
    // A partial failure still queued some, so refresh either way.
    onSettled: invalidate,
  })

  const columns = React.useMemo(() => buildColumns(setRowError), [])

  const failedCount = groups.filter((row) => row.syncStatus === "failed").length

  const organizations = React.useMemo(
    () =>
      [
        ...new Map(
          groups.map((row) => [row.organization.id, row.organization.name]),
        ).entries(),
      ]
        .map(([value, label]) => ({ label, value }))
        .toSorted((a, b) => a.label.localeCompare(b.label)),
    [groups],
  )

  return (
    <div className="flex flex-col gap-4">
      <FailedSyncAlert
        count={failedCount}
        error={retryFailed.error?.message ?? null}
        noun="security group"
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
          attachedCount: "hidden lg:table-cell",
          organization: "hidden md:table-cell",
          ruleCount: "hidden sm:table-cell",
        }}
        columns={columns}
        data={groups}
        empty={{
          description:
            "Reusable rule sets organizations create and attach to their instances show up here.",
          icon: IconShield,
          title: "No security groups",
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
            predicate: (row, value) => row.syncStatus === value,
          },
          {
            id: "usage",
            label: "Usage",
            options: [
              { label: "Attached", value: "attached" },
              { label: "Not attached", value: "unattached" },
            ],
            predicate: (row, value) =>
              (value === "attached") === row.attachedCount > 0,
          },
        ]}
        getRowId={(row) => row.id}
        noun="security group"
        onRowClick={(row) =>
          router.push(`/admin/firewalls/security-groups/${row.id}` as Route)
        }
        search={{
          placeholder: "Search name, organization…",
          text: (row) => [
            row.name,
            row.description,
            row.organization.name,
            row.pveName,
          ],
        }}
      />
    </div>
  )
}
