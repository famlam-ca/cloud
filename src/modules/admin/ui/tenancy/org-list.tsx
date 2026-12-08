"use client"

import { IconUsersGroup } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { AdminDataTable } from "../shared/data-table"

type Row =
  inferRouterOutputs<AppRouter>["admin"]["organization"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

const columns = columnHelper.columns([
  columnHelper.accessor("name", {
    cell: ({ row }) => (
      <div className="min-w-0">
        <Link
          className="font-medium hover:underline"
          href={`/admin/orgs/${row.original.id}` as Route}
        >
          {row.original.name}
        </Link>
        <p className="text-muted-foreground font-mono text-xs">
          {row.original.slug}
        </p>
      </div>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Organization" />
    ),
    sortFn: "text",
  }),
  columnHelper.display({
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.owners.map((o) => o.name).join(", ") || "—"}
      </span>
    ),
    header: () => <div>Owners</div>,
    id: "owners",
  }),
  columnHelper.accessor("memberCount", {
    cell: ({ row }) => (
      <span className="tabular-nums">{row.original.memberCount}</span>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Members" />
    ),
    sortFn: "alphanumeric",
  }),
  columnHelper.accessor("instanceCount", {
    cell: ({ row }) => (
      <span className="tabular-nums">{row.original.instanceCount}</span>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Instances" />
    ),
    sortFn: "alphanumeric",
  }),
  columnHelper.accessor("createdAt", {
    cell: ({ row }) => (
      <span className="text-muted-foreground text-sm">
        {timeAgo(row.original.createdAt)}
      </span>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Created" />
    ),
    sortFn: "alphanumeric",
  }),
])

export function AdminOrgList() {
  const router = useRouter()
  const [orgs] = api.admin.organization.list.useSuspenseQuery()

  return (
    <AdminDataTable
      columnClassName={{
        createdAt: "hidden lg:table-cell",
        memberCount: "hidden sm:table-cell",
        owners: "hidden md:table-cell",
      }}
      columns={columns}
      data={orgs}
      empty={{
        description: "Every user gets an organization when they first sign in.",
        icon: IconUsersGroup,
        title: "No organizations",
      }}
      filters={[
        {
          id: "usage",
          label: "Usage",
          options: [
            { label: "Has instances", value: "instances" },
            { label: "No instances", value: "empty" },
            { label: "Shared (2+ members)", value: "shared" },
          ],
          predicate: (row, value) =>
            value === "instances"
              ? row.instanceCount > 0
              : value === "empty"
                ? row.instanceCount === 0
                : row.memberCount > 1,
        },
      ]}
      getRowId={(row) => row.id}
      noun="organization"
      onRowClick={(row) => router.push(`/admin/orgs/${row.id}` as Route)}
      search={{
        placeholder: "Search name, slug, owner…",
        text: (row) => [row.name, row.slug, ...row.owners.map((o) => o.name)],
      }}
    />
  )
}
