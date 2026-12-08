"use client"

import {
  IconBox,
  IconDots,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import * as React from "react"
import { toast } from "sonner"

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
import { getResourcePlanIcon } from "@/modules/catalog/helpers/display"
import type { AppRouter } from "@/server/api/root"

import { formatMemory } from "../../helpers/format"
import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { CatalogStatus } from "../shared/status"
import { PlanFormDialog } from "./plan-form"

type Row = inferRouterOutputs<AppRouter>["admin"]["plan"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function buildColumns(
  onEdit: (row: Row) => void,
  onDelete: (row: Row) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => {
        const PlanIcon = getResourcePlanIcon(row.original.slug)
        return (
          <div className="flex items-center gap-3">
            <PlanIcon className="stroke-primary size-5 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium">{row.original.name}</p>
              <p className="text-muted-foreground font-mono text-xs">
                {row.original.slug}
              </p>
            </div>
          </div>
        )
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Plan" />
      ),
      sortFn: "text",
    }),
    columnHelper.accessor("status", {
      cell: ({ row }) => <CatalogStatus status={row.original.status} />,
      header: () => <div>Status</div>,
    }),
    columnHelper.accessor("cores", {
      cell: ({ row }) => (
        <span className="text-sm whitespace-nowrap">
          {row.original.cores} vCPU · {formatMemory(row.original.memory)} ·{" "}
          {row.original.disk} GB
        </span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Size" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.accessor("description", {
      cell: ({ row }) => (
        <span className="text-muted-foreground line-clamp-2 text-sm">
          {row.original.description}
        </span>
      ),
      header: () => <div>Description</div>,
    }),
    columnHelper.accessor("instanceCount", {
      cell: ({ row }) => (
        <span className="tabular-nums">
          {row.original.instanceCount}
          {row.original.totalInstanceCount > row.original.instanceCount ? (
            <span className="text-muted-foreground text-xs">
              {" "}
              ({row.original.totalInstanceCount} ever)
            </span>
          ) : null}
        </span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Instances" />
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
                disabled={row.original.totalInstanceCount > 0}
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

export function NewPlanButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <IconPlus />
        New plan
      </Button>
      <PlanFormDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

export function AdminPlanList() {
  const utils = api.useUtils()
  const [plans] = api.admin.plan.list.useSuspenseQuery()
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const remove = api.admin.plan.delete.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("Plan deleted")
      setDeleting(null)
      await utils.admin.plan.invalidate()
    },
  })

  const columns = React.useMemo(() => buildColumns(setEditing, setDeleting), [])

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-12",
          description: "hidden lg:table-cell",
          instanceCount: "hidden sm:table-cell",
        }}
        columns={columns}
        data={plans}
        empty={{
          description: "Create a plan so members can size their instances.",
          icon: IconBox,
          title: "No resource plans",
        }}
        filters={[
          {
            id: "status",
            label: "Statuses",
            options: [
              { label: "Active", value: "active" },
              { label: "Inactive", value: "inactive" },
              { label: "Deprecated", value: "deprecated" },
            ],
            predicate: (row, value) => row.status === value,
          },
        ]}
        getRowId={(row) => row.id}
        noun="plan"
        onRowClick={setEditing}
        search={{
          placeholder: "Search plans…",
          text: (row) => [row.name, row.slug, row.description],
        }}
      />
      <PlanFormDialog
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
        plan={editing ?? undefined}
      />
      <ConfirmDialog
        confirmLabel="Delete plan"
        description="Nothing has used this plan, so it can be removed for good."
        destructive
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
        onOpenChange={(open) => !open && setDeleting(null)}
        open={!!deleting}
        pending={remove.isPending}
        title={`Delete ${deleting?.name ?? "plan"}?`}
      />
    </>
  )
}
