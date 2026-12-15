"use client"

import {
  IconBrandUbuntu,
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
import { getCategoryIcon } from "@/modules/catalog/ui/catalog-icon"
import type { AppRouter } from "@/server/api/root"

import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { FamilyFormDialog } from "./family-form"
import { CatalogIconTile } from "./icon-field"

type Row =
  inferRouterOutputs<AppRouter>["admin"]["template"]["family"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function buildColumns(
  onEdit: (row: Row) => void,
  onDelete: (row: Row) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <CatalogIconTile
            fallback={getCategoryIcon(row.original.category)}
            value={row.original.icon}
          />
          <div>
            <p className="font-medium">{row.original.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {row.original.slug}
            </p>
          </div>
        </div>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Family" />
      ),
      sortFn: "text",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <Badge variant="secondary">{row.original.category?.name ?? "—"}</Badge>
      ),
      header: () => <div>Category</div>,
      id: "category",
    }),
    columnHelper.accessor("releaseCount", {
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.releaseCount}</span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Releases" />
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
                  aria-label={`Actions for ${row.original.name}`}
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
                disabled={row.original.releaseCount > 0}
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

export function NewFamilyButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)} variant="outline">
        <IconPlus />
        New family
      </Button>
      <FamilyFormDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

export function AdminFamilyList() {
  const utils = api.useUtils()
  const [families] = api.admin.template.family.list.useSuspenseQuery()
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const remove = api.admin.template.family.delete.useMutation({
    async onSuccess() {
      setDeleting(null)
      await Promise.all([
        utils.admin.template.invalidate(),
        utils.operatingSystem.invalidate(),
      ])
    },
  })

  const columns = React.useMemo(() => buildColumns(setEditing, setDeleting), [])
  const categories = [
    ...new Map(
      families.flatMap((f) =>
        f.category ? [[f.category.id, f.category]] : [],
      ),
    ).values(),
  ]

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-12",
          category: "hidden sm:table-cell",
        }}
        columns={columns}
        data={families}
        empty={{
          description:
            "Add a family, such as Ubuntu or Windows Server, before adding its releases.",
          icon: IconBrandUbuntu,
          title: "No families",
        }}
        filters={
          categories.length > 1
            ? [
                {
                  id: "category",
                  label: "Categories",
                  options: categories.map((c) => ({
                    label: c.name,
                    value: c.id,
                  })),
                  predicate: (row, value) => row.categoryId === value,
                },
              ]
            : []
        }
        getRowId={(row) => row.id}
        noun="family"
        nounPlural="families"
        onRowClick={setEditing}
        search={{
          placeholder: "Search families…",
          text: (row) => [row.name, row.slug, row.category?.name ?? null],
        }}
        toolbar={<NewFamilyButton />}
      />
      <FamilyFormDialog
        family={editing ?? undefined}
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
      />
      <ConfirmDialog
        confirmLabel="Delete family"
        description="No release belongs to this family, so it can be removed."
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
        title={`Delete ${deleting?.name ?? "family"}?`}
      />
    </>
  )
}
