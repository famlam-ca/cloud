"use client"

import { IconKey, IconTrash } from "@tabler/icons-react"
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

type Row = inferRouterOutputs<AppRouter>["admin"]["sshKey"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function buildColumns(onDelete: (row: Row) => void) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-medium">{row.original.name}</p>
          <p className="text-muted-foreground max-w-72 truncate font-mono text-xs">
            {row.original.fingerprint}
          </p>
        </div>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Key" />
      ),
      sortFn: "text",
    }),
    columnHelper.accessor("type", {
      cell: ({ row }) => <Badge variant="secondary">{row.original.type}</Badge>,
      header: () => <div>Type</div>,
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="min-w-0 text-sm">
          <Link
            className="hover:underline"
            href={`/admin/orgs/${row.original.organization.id}` as Route}
          >
            {row.original.organization.name}
          </Link>
          <p className="text-muted-foreground text-xs">
            by{" "}
            <Link
              className="hover:underline"
              href={`/admin/users/${row.original.owner.id}` as Route}
            >
              {row.original.owner.name}
            </Link>
          </p>
        </div>
      ),
      header: () => <div>Organization</div>,
      id: "organization",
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
        <DataTableColumnHeader column={column} title="Added" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex justify-end">
          <Button
            aria-label={`Delete ${row.original.name}`}
            onClick={() => onDelete(row.original)}
            size="icon"
            variant="ghost"
          >
            <IconTrash className="text-destructive" />
          </Button>
        </div>
      ),
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

export function AdminSSHKeyList() {
  const utils = api.useUtils()
  const [keys] = api.admin.sshKey.list.useSuspenseQuery()
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const remove = api.admin.sshKey.delete.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("SSH key deleted")
      setDeleting(null)
      await Promise.all([
        utils.admin.sshKey.invalidate(),
        utils.admin.overview.invalidate(),
      ])
    },
  })

  const columns = React.useMemo(() => buildColumns(setDeleting), [])
  const organizations = React.useMemo(
    () =>
      [
        ...new Map(
          keys.map((k) => [k.organization.id, k.organization.name]),
        ).entries(),
      ]
        .map(([value, label]) => ({ label, value }))
        .toSorted((a, b) => a.label.localeCompare(b.label)),
    [keys],
  )

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-12",
          createdAt: "hidden xl:table-cell",
          instanceCount: "hidden sm:table-cell",
          organization: "hidden md:table-cell",
          type: "hidden lg:table-cell",
        }}
        columns={columns}
        data={keys}
        empty={{
          description: "Keys organizations import or generate show up here.",
          icon: IconKey,
          title: "No SSH keys",
        }}
        filters={[
          {
            id: "organization",
            label: "Organizations",
            options: organizations,
            predicate: (row, value) => row.organization.id === value,
          },
          {
            id: "usage",
            label: "Usage",
            options: [
              { label: "In use", value: "used" },
              { label: "Unused", value: "unused" },
            ],
            predicate: (row, value) =>
              (value === "used") === row.instanceCount > 0,
          },
        ]}
        getRowId={(row) => row.id}
        noun="key"
        search={{
          placeholder: "Search name, fingerprint, owner…",
          text: (row) => [
            row.name,
            row.fingerprint,
            row.owner.name,
            row.owner.email,
          ],
        }}
      />
      <ConfirmDialog
        confirmLabel="Delete key"
        description={
          deleting && deleting.instanceCount > 0
            ? `It's attached to ${deleting.instanceCount} live instance${deleting.instanceCount === 1 ? "" : "s"}. Those keep the key in their authorized_keys; only the platform record goes.`
            : "The key is removed from its organization."
        }
        destructive
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
        onOpenChange={(open) => !open && setDeleting(null)}
        open={!!deleting}
        pending={remove.isPending}
        title={`Delete ${deleting?.name ?? "key"}?`}
      />
    </>
  )
}
