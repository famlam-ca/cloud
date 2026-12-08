"use client"

import { IconNetwork } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"
import { toast } from "sonner"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { InstanceStatus } from "../shared/status"

export type AllocationRow =
  inferRouterOutputs<AppRouter>["admin"]["allocation"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, AllocationRow>()

export function buildAllocationColumns(
  onRelease: (row: AllocationRow) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor("ipAddress", {
      cell: ({ row }) => (
        <div>
          <p className="font-mono">{row.original.ipAddress}</p>
          <p className="text-muted-foreground font-mono text-xs">
            {row.original.macAddress ?? "no MAC"}
          </p>
        </div>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Address" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => {
        const instance = row.original.instance
        return instance ? (
          <div className="min-w-0">
            <Link
              className="font-medium hover:underline"
              href={`/admin/instances/${instance.id}` as Route}
            >
              {instance.hostname}
            </Link>
            <p className="text-muted-foreground text-xs">
              {instance.organization.name}
            </p>
          </div>
        ) : (
          <span className="text-muted-foreground">No instance</span>
        )
      },
      header: () => <div>Instance</div>,
      id: "instance",
    }),
    columnHelper.display({
      cell: ({ row }) =>
        row.original.instance ? (
          <InstanceStatus status={row.original.instance.status} />
        ) : (
          "—"
        ),
      header: () => <div>Status</div>,
      id: "status",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary">{row.original.network.name}</Badge>
          {row.original.isPrimary ? (
            <Badge variant="outline">Primary</Badge>
          ) : null}
          {row.original.orphaned ? (
            <Badge variant="destructive">Orphaned</Badge>
          ) : null}
        </div>
      ),
      header: () => <div>Network</div>,
      id: "network",
    }),
    columnHelper.accessor("createdAt", {
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {timeAgo(row.original.createdAt)}
        </span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Allocated" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) =>
        row.original.orphaned ? (
          <div className="flex justify-end">
            <Button
              onClick={() => onRelease(row.original)}
              size="xs"
              variant="destructive"
            >
              Release
            </Button>
          </div>
        ) : null,
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

export function useReleaseAllocation() {
  const utils = api.useUtils()
  const [releasing, setReleasing] = React.useState<AllocationRow | null>(null)

  const release = api.admin.allocation.release.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess(data) {
      toast.success(`${data.ipAddress} released`)
      setReleasing(null)
      await Promise.all([
        utils.admin.allocation.invalidate(),
        utils.admin.network.invalidate(),
        utils.admin.overview.invalidate(),
      ])
    },
  })

  const dialog = (
    <ConfirmDialog
      confirmLabel="Release address"
      description={`Removes the allocation and its Kea lease and reservation, so ${releasing?.ipAddress ?? "the address"} can be handed out again.`}
      destructive
      onConfirm={() => releasing && release.mutate({ id: releasing.id })}
      onOpenChange={(open) => !open && setReleasing(null)}
      open={!!releasing}
      pending={release.isPending}
      title={`Release ${releasing?.ipAddress ?? "address"}?`}
    />
  )

  return { dialog, setReleasing }
}

export function AdminAllocationList() {
  const [allocations] = api.admin.allocation.list.useSuspenseQuery()
  const { dialog, setReleasing } = useReleaseAllocation()
  const columns = React.useMemo(
    () => buildAllocationColumns(setReleasing),
    [setReleasing],
  )

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-24",
          createdAt: "hidden xl:table-cell",
          network: "hidden lg:table-cell",
          status: "hidden md:table-cell",
        }}
        columns={columns}
        data={allocations}
        empty={{
          description: "Addresses are allocated when instances are created.",
          icon: IconNetwork,
          title: "No IP allocations",
        }}
        filters={[
          {
            id: "state",
            label: "States",
            options: [
              { label: "In use", value: "used" },
              { label: "Orphaned", value: "orphaned" },
            ],
            predicate: (row, value) => (value === "orphaned") === row.orphaned,
          },
        ]}
        getRowId={(row) => row.id}
        noun="allocation"
        search={{
          placeholder: "Search IP, MAC, hostname…",
          text: (row) => [
            row.ipAddress,
            row.macAddress,
            row.instance?.hostname ?? null,
            row.instance?.organization.name ?? null,
          ],
        }}
      />
      {dialog}
    </>
  )
}
