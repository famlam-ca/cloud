"use client"

import {
  IconCategory,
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
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api/client"
import { DEFAULT_OS_ICON } from "@/modules/catalog/ui/catalog-icon"
import type { AppRouter } from "@/server/api/root"

import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { CategoryFormDialog } from "./category-form"
import { CatalogIconTile } from "./icon-field"

type Row =
  inferRouterOutputs<AppRouter>["admin"]["template"]["category"]["list"][number]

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
            fallback={DEFAULT_OS_ICON}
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
        <DataTableColumnHeader column={column} title="Category" />
      ),
      sortFn: "text",
    }),
    columnHelper.accessor("familyCount", {
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.familyCount}</span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Families" />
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
                disabled={row.original.familyCount > 0}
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

export function NewCategoryButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)} variant="outline">
        <IconPlus />
        New category
      </Button>
      <CategoryFormDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

export function AdminCategoryList() {
  const utils = api.useUtils()
  const [categories] = api.admin.template.category.list.useSuspenseQuery()
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const remove = api.admin.template.category.delete.useMutation({
    async onSuccess() {
      setDeleting(null)
      await Promise.all([
        utils.admin.template.invalidate(),
        utils.operatingSystem.invalidate(),
      ])
    },
  })

  const columns = React.useMemo(() => buildColumns(setEditing, setDeleting), [])

  return (
    <>
      <AdminDataTable
        columnClassName={{ actions: "w-12" }}
        columns={columns}
        data={categories}
        empty={{
          description: "Add a category, such as Linux, before adding families.",
          icon: IconCategory,
          title: "No categories",
        }}
        getRowId={(row) => row.id}
        noun="category"
        nounPlural="categories"
        onRowClick={setEditing}
        search={{
          placeholder: "Search categories…",
          text: (row) => [row.name, row.slug],
        }}
        toolbar={<NewCategoryButton />}
      />
      <CategoryFormDialog
        category={editing ?? undefined}
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
      />
      <ConfirmDialog
        confirmLabel="Delete category"
        description="No family belongs to this category, so it can be removed."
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
        title={`Delete ${deleting?.name ?? "category"}?`}
      />
    </>
  )
}
