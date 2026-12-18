"use client"

import { IconArrowsDiff, IconTrashX } from "@tabler/icons-react"
import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import { toast } from "sonner"

import { QueryError } from "@/components/query-error"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api } from "@/lib/api/client"

import { timeAgo } from "../../helpers/format"

export function Schedules() {
  const utils = api.useUtils()
  const query = api.admin.infra.schedulers.useQuery(undefined, { retry: false })

  const reconcile = api.admin.infra.reconcileBackups.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess(data) {
      toast.success(
        `Backup schedules reconciled (+${data.added} / -${data.removed})`,
      )
      await utils.admin.infra.invalidate()
    },
  })
  const cleanup = api.admin.infra.runCleanupNow.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess: () => toast.success("Activity cleanup queued"),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Repeating jobs</CardTitle>
        <CardDescription>
          BullMQ job schedulers. The database is the source of truth for
          backups; reconcile if they drift.
        </CardDescription>
        <CardAction className="flex gap-2">
          <Button
            disabled={cleanup.isPending}
            onClick={() => cleanup.mutate()}
            size="sm"
            variant="outline"
          >
            {cleanup.isPending ? <Spinner /> : <IconTrashX />}
            Run cleanup now
          </Button>
          <Button
            disabled={reconcile.isPending}
            onClick={() => reconcile.mutate()}
            size="sm"
          >
            {reconcile.isPending ? <Spinner /> : <IconArrowsDiff />}
            Reconcile backups
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-40" />
        ) : query.error ? (
          <QueryError
            message={query.error.message}
            onRetry={() => void query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No schedulers registered.
          </p>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-3">Schedule</TableHead>
                  <TableHead className="px-3">Pattern</TableHead>
                  <TableHead className="px-3">Next run</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.map((s) => (
                  <TableRow key={`${s.queue}:${s.id}`}>
                    <TableCell className="px-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{s.queue}</Badge>
                        {s.instance ? (
                          <Link
                            className="hover:underline"
                            href={`/admin/instances/${s.instance.id}` as Route}
                          >
                            {s.instance.hostname}
                          </Link>
                        ) : s.queue === "backup" ? (
                          <span className="text-sm text-destructive">
                            Unknown instance
                          </span>
                        ) : (
                          <span className="text-sm">Nightly purge</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 font-mono text-xs">
                      {s.pattern ?? "—"}
                      {s.tz ? (
                        <span className="text-muted-foreground"> · {s.tz}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="px-3 text-sm whitespace-nowrap">
                      {s.next ? (
                        <span title={formatDate(s.next, "PPpp")}>
                          {timeAgo(s.next)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
