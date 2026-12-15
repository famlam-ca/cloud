"use client"

import {
  IconDatabase,
  IconDots,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import * as React from "react"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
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
import { getFamilyIcon } from "@/modules/catalog/ui/catalog-icon"
import type { AppRouter } from "@/server/api/root"

import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { ReleaseFormDialog } from "./release-form"

type Row =
  inferRouterOutputs<AppRouter>["admin"]["template"]["release"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function buildColumns(
  onEdit: (row: Row) => void,
  onDelete: (row: Row) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor((row) => `${row.family.name} ${row.version}`, {
      cell: ({ row }) => {
        const FamilyIcon = getFamilyIcon(row.original.family)
        return (
          <div className="flex items-center gap-3">
            <FamilyIcon aria-hidden className="size-5 shrink-0" />
            <div>
              <p className="font-medium">
                {row.original.family.name} {row.original.version}
              </p>
              <p className="text-xs text-muted-foreground capitalize">
                {row.original.codename ?? "—"}
              </p>
            </div>
          </div>
        )
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Release" />
      ),
      id: "release",
      sortFn: "text",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Badge variant="secondary">
            {row.original.family.category?.name ?? "—"}
          </Badge>
          {row.original.isLts ? <Badge variant="outline">LTS</Badge> : null}
        </div>
      ),
      header: () => <div>Category</div>,
      id: "category",
    }),
    columnHelper.accessor("templateCount", {
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.templateCount}</span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Templates" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label="Release actions"
                  size="icon"
                  variant="ghost"
                />
              }
            >
              <IconDots className="text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(row.original)}>
                <IconPencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={row.original.templateCount > 0}
                onClick={() => onDelete(row.original)}
                variant="destructive"
              >
                <IconTrash />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

export function NewReleaseButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)} variant="outline">
        <IconPlus />
        New release
      </Button>
      <ReleaseFormDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

export function AdminReleaseList() {
  const utils = api.useUtils()
  const [releases] = api.admin.template.release.list.useSuspenseQuery()
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const remove = api.admin.template.release.delete.useMutation({
    async onSuccess() {
      setDeleting(null)
      await utils.admin.template.invalidate()
    },
  })

  const columns = React.useMemo(() => buildColumns(setEditing, setDeleting), [])

  return (
    <>
      <AdminDataTable
        columnClassName={{ actions: "w-12" }}
        columns={columns}
        data={releases}
        empty={{
          description: "Add a release before registering its templates.",
          icon: IconDatabase,
          title: "No releases",
        }}
        getRowId={(row) => row.id}
        noun="release"
        onRowClick={setEditing}
        search={{
          placeholder: "Search releases…",
          text: (row) => [row.family.name, row.version, row.codename],
        }}
        toolbar={<NewReleaseButton />}
      />
      <ReleaseFormDialog
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
        release={editing ?? undefined}
      />
      <ConfirmDialog
        confirmLabel="Delete release"
        description="No template uses this release, so it can be removed."
        destructive
        error={remove.error?.message}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
        onOpenChange={(open) => {
          if (open) return
          setDeleting(null)
          remove.reset()
        }}
        open={!!deleting}
        pending={remove.isPending}
        title="Delete release?"
      />
    </>
  )
}
