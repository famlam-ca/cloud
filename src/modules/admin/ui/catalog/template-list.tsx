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
import { toast } from "sonner"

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
import { getOperatingSystemFamilyIcon } from "@/modules/catalog/helpers/display"
import type { AppRouter } from "@/server/api/root"

import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { CatalogStatus } from "../shared/status"
import { TemplateFormDialog } from "./template-form"

type Row = inferRouterOutputs<AppRouter>["admin"]["template"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function buildColumns(
  onEdit: (row: Row) => void,
  onDelete: (row: Row) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => {
        const FamilyIcon = getOperatingSystemFamilyIcon(
          row.original.release?.family,
        )
        return (
          <div className="flex items-center gap-3">
            <FamilyIcon className="size-5 shrink-0" />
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
        <DataTableColumnHeader column={column} title="Template" />
      ),
      sortFn: "text",
    }),
    columnHelper.accessor("status", {
      cell: ({ row }) => <CatalogStatus status={row.original.status} />,
      header: () => <div>Status</div>,
    }),
    columnHelper.accessor("pveVmid", {
      cell: ({ row }) => (
        <span className="font-mono text-sm">{row.original.pveVmid}</span>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="VMID" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => {
        const release = row.original.release
        return release ? (
          <div className="flex flex-wrap items-center gap-1.5 text-sm capitalize">
            {release.family} {release.version}
            {release.isLts ? <Badge variant="outline">LTS</Badge> : null}
            {row.original.cloudInitEnabled ? (
              <Badge variant="secondary">cloud-init</Badge>
            ) : null}
          </div>
        ) : (
          "—"
        )
      },
      header: () => <div>Release</div>,
      id: "release",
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

export function NewTemplateButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <IconPlus />
        Register template
      </Button>
      <TemplateFormDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

export function AdminTemplateList() {
  const utils = api.useUtils()
  const [templates] = api.admin.template.list.useSuspenseQuery()
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)

  const remove = api.admin.template.delete.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("Template deleted")
      setDeleting(null)
      await utils.admin.template.invalidate()
    },
  })

  const columns = React.useMemo(() => buildColumns(setEditing, setDeleting), [])

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-12",
          instanceCount: "hidden sm:table-cell",
          pveVmid: "hidden md:table-cell",
          release: "hidden lg:table-cell",
        }}
        columns={columns}
        data={templates}
        empty={{
          description: "Register a Proxmox template so members can deploy it.",
          icon: IconDatabase,
          title: "No templates",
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
        noun="template"
        onRowClick={setEditing}
        search={{
          placeholder: "Search templates…",
          text: (row) => [row.name, row.slug, String(row.pveVmid)],
        }}
      />
      <TemplateFormDialog
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
        template={editing ?? undefined}
      />
      <ConfirmDialog
        confirmLabel="Delete template"
        description="Only templates no instance has ever used can be deleted. The Proxmox template itself is left alone."
        destructive
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
        onOpenChange={(open) => !open && setDeleting(null)}
        open={!!deleting}
        pending={remove.isPending}
        title={`Delete ${deleting?.name ?? "template"}?`}
      />
    </>
  )
}
