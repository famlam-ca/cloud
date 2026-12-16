"use client"

import {
  IconCloudDownload,
  IconDatabase,
  IconDots,
  IconPencil,
  IconPlus,
  IconRefresh,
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
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { getFamilyIcon } from "@/modules/catalog/ui/catalog-icon"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import {
  TEMPLATE_BUILD_STAGE_LABELS,
  isActiveBuild,
} from "../../schemas/template-build"
import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"
import { CatalogStatus } from "../shared/status"
import { TemplateBuildDialog } from "./template-build-dialog"
import { TemplateFormDialog } from "./template-form"

type Row = inferRouterOutputs<AppRouter>["admin"]["template"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

const BUILD_POLL_INTERVAL_MS = 3000

function buildingNow(row: Row) {
  return !!row.build && isActiveBuild(row.build)
}

function ProxmoxCell({
  onBuild,
  row,
}: {
  onBuild: (row: Row) => void
  row: Row
}) {
  const build = row.build
  if (build && isActiveBuild(build)) {
    return (
      <div className="flex flex-col gap-0.5">
        <Badge variant="secondary">
          <Spinner />
          {build.stage ? TEMPLATE_BUILD_STAGE_LABELS[build.stage] : "Queued…"}
        </Badge>
        {build.startedAt ? (
          <span className="text-xs text-muted-foreground">
            Started {timeAgo(build.startedAt)}
          </span>
        ) : null}
      </div>
    )
  }

  const failed = build?.status === "failed" && row.proxmox !== "template"
  if (row.proxmox === "missing" || failed) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={failed ? "destructive" : "warning"}>
          {failed ? "Build failed" : "Not in Proxmox"}
        </Badge>
        <Button
          onClick={(e) => {
            e.stopPropagation()
            onBuild(row)
          }}
          size="xs"
          variant="outline"
        >
          <IconCloudDownload />
          {failed ? "Retry" : "Build"}
        </Button>
      </div>
    )
  }

  switch (row.proxmox) {
    case "template":
      return <Badge variant="success">In Proxmox</Badge>
    case "vm":
      return <Badge variant="destructive">Not a template</Badge>
    default:
      return <span className="text-sm text-muted-foreground">Unknown</span>
  }
}

function buildColumns(
  onEdit: (row: Row) => void,
  onDelete: (row: Row) => void,
  onBuild: (row: Row) => void,
) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => {
        const FamilyIcon = getFamilyIcon(row.original.release?.family)
        return (
          <div className="flex items-center gap-3">
            <FamilyIcon aria-hidden className="size-5 shrink-0" />
            <div>
              <p className="font-medium">{row.original.name}</p>
              <p className="font-mono text-xs text-muted-foreground">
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
    columnHelper.display({
      cell: ({ row }) => <ProxmoxCell onBuild={onBuild} row={row.original} />,
      header: () => <div>Proxmox</div>,
      id: "proxmox",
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
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            {release.family?.name} {release.version}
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
              {row.original.proxmox === "template" ? (
                <DropdownMenuItem
                  disabled={buildingNow(row.original)}
                  onClick={() => onBuild(row.original)}
                >
                  <IconRefresh />
                  Rebuild from image
                </DropdownMenuItem>
              ) : row.original.proxmox === "missing" ? (
                <DropdownMenuItem
                  disabled={buildingNow(row.original)}
                  onClick={() => onBuild(row.original)}
                >
                  <IconCloudDownload />
                  Build from image
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={buildingNow(row.original)}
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
  const [mode, setMode] = React.useState<"image" | "manual">("image")
  const [building, setBuilding] = React.useState<string | null>(null)

  function add(next: "image" | "manual") {
    setMode(next)
    setOpen(true)
  }

  return (
    <>
      <Button onClick={() => add("manual")} variant="outline">
        <IconPlus />
        Add manually
      </Button>
      <Button onClick={() => add("image")}>
        <IconCloudDownload />
        Add from cloud image
      </Button>
      <TemplateFormDialog
        mode={mode}
        onCreated={(created) => {
          if (created.proxmox === "missing" && created.imageUrl) {
            setBuilding(created.id)
          }
        }}
        onOpenChange={setOpen}
        open={open}
      />
      <TemplateBuildDialog
        onOpenChange={(next) => !next && setBuilding(null)}
        open={!!building}
        templateId={building}
      />
    </>
  )
}

export function AdminTemplateList() {
  const utils = api.useUtils()
  const [templates] = api.admin.template.list.useSuspenseQuery(undefined, {
    refetchInterval: (query) =>
      query.state.data?.some(buildingNow) ? BUILD_POLL_INTERVAL_MS : false,
  })
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [deleting, setDeleting] = React.useState<Row | null>(null)
  const [building, setBuilding] = React.useState<Row | null>(null)

  const activeBuilds = templates.filter(buildingNow).length
  const previousActive = React.useRef(activeBuilds)
  React.useEffect(() => {
    if (activeBuilds < previousActive.current) {
      void utils.operatingSystem.invalidate()
      void utils.admin.overview.invalidate()
    }
    previousActive.current = activeBuilds
  }, [activeBuilds, utils])

  const remove = api.admin.template.delete.useMutation({
    async onSuccess() {
      setDeleting(null)
      await utils.admin.template.invalidate()
    },
  })

  const columns = React.useMemo(
    () => buildColumns(setEditing, setDeleting, setBuilding),
    [],
  )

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
      <TemplateBuildDialog
        onOpenChange={(open) => !open && setBuilding(null)}
        open={!!building}
        templateId={building?.id ?? null}
      />
      <ConfirmDialog
        confirmLabel="Delete template"
        description="Only templates no instance has ever used can be deleted. The Proxmox template itself is left alone."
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
        title={`Delete ${deleting?.name ?? "template"}?`}
      />
    </>
  )
}
