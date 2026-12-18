"use client"

import { IconPlugConnected } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import { formatDate } from "date-fns"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { QueryError } from "@/components/query-error"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api/client"

import { AdminDataTable } from "../shared/data-table"

type Lease = {
  address: string
  expire: number
  hostname: string
  hwaddr: string
  reserved: boolean
}

const columnHelper = createColumnHelper<DataTableFeatures, Lease>()

const columns = columnHelper.columns([
  columnHelper.accessor("address", {
    cell: ({ row }) => (
      <span className="font-mono">{row.original.address}</span>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Address" />
    ),
    sortFn: "alphanumeric",
  }),
  columnHelper.accessor("hostname", {
    cell: ({ row }) => row.original.hostname || "—",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Hostname" />
    ),
    sortFn: "text",
  }),
  columnHelper.accessor("hwaddr", {
    cell: ({ row }) => (
      <span className="font-mono text-xs">{row.original.hwaddr}</span>
    ),
    header: () => <div>MAC</div>,
  }),
  columnHelper.accessor("reserved", {
    cell: ({ row }) =>
      row.original.reserved ? (
        <Badge variant="success">Reserved</Badge>
      ) : (
        <Badge variant="warning">Dynamic</Badge>
      ),
    header: () => <div>Type</div>,
  }),
  columnHelper.accessor("expire", {
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground">
        {row.original.expire
          ? formatDate(new Date(row.original.expire * 1000), "PPp")
          : "—"}
      </span>
    ),
    header: () => <div>Expires</div>,
  }),
])

export function DhcpLeases() {
  const query = api.admin.network.dhcp.useQuery(undefined, { retry: false })

  if (query.isPending) return <Skeleton className="h-64" />
  if (query.error || !query.data.ok) {
    return (
      <QueryError
        message={
          query.error?.message ??
          (query.data && !query.data.ok ? query.data.error : "")
        }
        onRetry={() => void query.refetch()}
        title="OPNsense is unreachable"
      />
    )
  }

  return (
    <AdminDataTable
      columnClassName={{
        expire: "hidden lg:table-cell",
        hwaddr: "hidden md:table-cell",
      }}
      columns={columns}
      data={query.data.leases}
      empty={{
        description: `Nothing in ${query.data.subnet} has a lease right now.`,
        icon: IconPlugConnected,
        title: "No active leases",
      }}
      filters={[
        {
          id: "type",
          label: "Types",
          options: [
            { label: "Reserved", value: "reserved" },
            { label: "Dynamic", value: "dynamic" },
          ],
          predicate: (row, value) => (value === "reserved") === row.reserved,
        },
      ]}
      getRowId={(row) => row.address}
      noun="lease"
      search={{
        placeholder: "Search address, hostname, MAC…",
        text: (row) => [row.address, row.hostname, row.hwaddr],
      }}
    />
  )
}
