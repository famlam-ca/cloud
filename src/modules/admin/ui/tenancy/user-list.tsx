"use client"

import { IconUsers } from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { initials } from "@/helpers/initials"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { AdminDataTable } from "../shared/data-table"

type Row = inferRouterOutputs<AppRouter>["admin"]["user"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

export function UserBadges({
  user,
}: {
  user: Pick<Row, "banned" | "isAdmin">
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {user.isAdmin ? (
        <Badge>Admin</Badge>
      ) : (
        <Badge variant="outline">User</Badge>
      )}
      {user.banned ? <Badge variant="destructive">Banned</Badge> : null}
    </div>
  )
}

const columns = columnHelper.columns([
  columnHelper.accessor("name", {
    cell: ({ row }) => (
      <Link
        className="group/user flex min-w-0 items-center gap-3"
        href={`/admin/users/${row.original.id}` as Route}
      >
        <Avatar className="size-9">
          <AvatarImage
            alt={row.original.name}
            src={row.original.image ?? undefined}
          />
          <AvatarFallback>{initials(row.original.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-medium group-hover/user:underline">
            {row.original.name}
          </p>
          <p className="text-muted-foreground truncate text-xs">
            {row.original.email}
          </p>
        </div>
      </Link>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="User" />
    ),
    sortFn: "text",
  }),
  columnHelper.display({
    cell: ({ row }) => <UserBadges user={row.original} />,
    header: () => <div>Role</div>,
    id: "role",
  }),
  columnHelper.accessor("organizationCount", {
    cell: ({ row }) => (
      <span className="tabular-nums">{row.original.organizationCount}</span>
    ),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Orgs" />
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
      <DataTableColumnHeader column={column} title="Joined" />
    ),
    sortFn: "alphanumeric",
  }),
])

export function AdminUserList() {
  const router = useRouter()
  const [users] = api.admin.user.list.useSuspenseQuery()

  return (
    <AdminDataTable
      columnClassName={{
        createdAt: "hidden md:table-cell",
        organizationCount: "hidden sm:table-cell",
      }}
      columns={columns}
      data={users}
      empty={{
        description: "Users appear after they sign in through Authentik.",
        icon: IconUsers,
        title: "No users",
      }}
      filters={[
        {
          id: "role",
          label: "Roles",
          options: [
            { label: "Admins", value: "admin" },
            { label: "Users", value: "user" },
            { label: "Banned", value: "banned" },
          ],
          predicate: (row, value) =>
            value === "admin"
              ? row.isAdmin
              : value === "banned"
                ? row.banned
                : !row.isAdmin,
        },
      ]}
      getRowId={(row) => row.id}
      noun="user"
      onRowClick={(row) => router.push(`/admin/users/${row.id}` as Route)}
      search={{
        placeholder: "Search name or email…",
        text: (row) => [row.name, row.email],
      }}
    />
  )
}
