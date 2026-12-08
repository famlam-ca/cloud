"use client"

import { IconApi, IconTrash } from "@tabler/icons-react"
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
import { timeAgo } from "@/modules/admin/helpers/format"
import type { AppRouter } from "@/server/api/root"

import { ConfirmDialog } from "../shared/confirm-dialog"
import { AdminDataTable } from "../shared/data-table"

type Row = inferRouterOutputs<AppRouter>["admin"]["apiKey"]["list"][number]

const columnHelper = createColumnHelper<DataTableFeatures, Row>()

function keyState(row: Row): {
  label: string
  variant: "success" | "warning" | "destructive"
} {
  if (!row.enabled) return { label: "Disabled", variant: "destructive" }
  if (row.expiresAt && row.expiresAt < new Date()) {
    return { label: "Expired", variant: "destructive" }
  }
  if (!row.creatorIsMember) return { label: "Creator left", variant: "warning" }
  return { label: "Active", variant: "success" }
}

function buildColumns(onRevoke: (row: Row) => void) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.name ?? "Unnamed key"}</p>
          <p className="text-muted-foreground font-mono text-xs">
            {row.original.start ? `${row.original.start}…` : "—"}
          </p>
        </div>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Key" />
      ),
      sortFn: "text",
    }),
    columnHelper.display({
      cell: ({ row }) => {
        const state = keyState(row.original)
        return <Badge variant={state.variant}>{state.label}</Badge>
      },
      header: () => <div>State</div>,
      id: "state",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="min-w-0 text-sm">
          {row.original.organization ? (
            <Link
              className="hover:underline"
              href={`/admin/orgs/${row.original.organization.id}` as Route}
            >
              {row.original.organization.name}
            </Link>
          ) : (
            "-"
          )}
          {row.original.creator ? (
            <p className="text-muted-foreground text-xs">
              by{" "}
              <Link
                className="hover:underline"
                href={`/admin/users/${row.original.creator.id}` as Route}
              >
                {row.original.creator.name}
              </Link>
            </p>
          ) : null}
        </div>
      ),
      header: () => <div>Organization</div>,
      id: "organization",
    }),
    columnHelper.accessor("requestCount", {
      cell: ({ row }) => (
        <div className="text-sm">
          <p className="tabular-nums">{row.original.requestCount}</p>
          <p className="text-muted-foreground text-xs">
            last {timeAgo(row.original.lastRequest)}
          </p>
        </div>
      ),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Requests" />
      ),
      sortFn: "alphanumeric",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {row.original.expiresAt ? timeAgo(row.original.expiresAt) : "Never"}
        </span>
      ),
      header: () => <div>Expires</div>,
      id: "expires",
    }),
    columnHelper.display({
      cell: ({ row }) => (
        <div className="flex justify-end">
          <Button
            aria-label="Revoke key"
            onClick={() => onRevoke(row.original)}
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

export function AdminApiKeyList() {
  const utils = api.useUtils()

  const [keys] = api.admin.apiKey.list.useSuspenseQuery()

  const [revoking, setRevoking] = React.useState<Row | null>(null)

  const revoke = api.admin.apiKey.revoke.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("API key revoked")
      setRevoking(null)
      await Promise.all([
        utils.admin.apiKey.invalidate(),
        utils.admin.overview.invalidate(),
      ])
    },
  })

  const columns = React.useMemo(() => buildColumns(setRevoking), [])

  return (
    <>
      <AdminDataTable
        columnClassName={{
          actions: "w-12",
          expires: "hidden xl:table-cell",
          organization: "hidden md:table-cell",
          requestCount: "hidden lg:table-cell",
        }}
        columns={columns}
        data={keys}
        empty={{
          description:
            "Organization API keys show up here once members create them.",
          icon: IconApi,
          title: "No API keys",
        }}
        filters={[
          {
            id: "state",
            label: "State",
            options: [
              { label: "Active", value: "active" },
              { label: "Creator left", value: "creator-left" },
              { label: "Expired", value: "expired" },
              { label: "Disabled", value: "disabled" },
            ],
            predicate: (row, value) => keyState(row).label === value,
          },
        ]}
        getRowId={(row) => row.id}
        noun="key"
        search={{
          placeholder: "Search name, org, creator…",
          text: (row) => [
            row.name,
            row.start,
            row.organization?.name ?? null,
            row.creator?.name ?? null,
          ],
        }}
      />
      <ConfirmDialog
        confirmLabel="Revoke key"
        description="Requests using this key fail immediately. The organization sees the revocation in its activity."
        destructive
        onConfirm={() => revoking && revoke.mutate({ id: revoking.id })}
        onOpenChange={(open) => !open && setRevoking(null)}
        open={!!revoking}
        pending={revoke.isPending}
        title={`Revoke ${revoking?.name ?? "this key"}?`}
      />
    </>
  )
}
