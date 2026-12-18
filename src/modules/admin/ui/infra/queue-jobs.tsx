"use client"

import {
  IconArrowLeft,
  IconPlayerTrackNext,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import { formatDate } from "date-fns"
import Link from "next/link"
import * as React from "react"
import { toast } from "sonner"

import { JsonCodeBlock } from "@/components/json-code-block"
import { QueryError } from "@/components/query-error"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api/client"
import type { QueueJobState, QueueSlug } from "@/modules/admin/queues/registry"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { DetailList } from "../shared/detail-list"

type Job = inferRouterOutputs<AppRouter>["admin"]["infra"]["jobs"][number]

const STATES: QueueJobState[] = [
  "failed",
  "active",
  "waiting",
  "delayed",
  "completed",
]

export function QueueJobs({
  initialState,
  queue,
}: {
  initialState: QueueJobState
  queue: QueueSlug
}) {
  const utils = api.useUtils()
  const [state, setState] = React.useState<QueueJobState>(initialState)
  const [selected, setSelected] = React.useState<Job | null>(null)

  const { data: queues } = api.admin.infra.queues.useQuery()
  const info = queues?.find((q) => q.slug === queue)

  const jobs = api.admin.infra.jobs.useQuery(
    { limit: 100, queue, state },
    { refetchInterval: 5000, retry: false },
  )

  const done = (message: string) => async () => {
    toast.success(message)
    setSelected(null)
    await utils.admin.infra.invalidate()
  }
  const onError = (error: { message: string }) => toast.error(error.message)
  const retry = api.admin.infra.retryJob.useMutation({
    onError,
    onSuccess: done("Job retried"),
  })
  const remove = api.admin.infra.removeJob.useMutation({
    onError,
    onSuccess: done("Job removed"),
  })
  const promote = api.admin.infra.promoteJob.useMutation({
    onError,
    onSuccess: done("Job will run now"),
  })

  function jobActions(job: Job) {
    return (
      <div className="flex justify-end gap-1">
        {state === "failed" ? (
          <Button
            aria-label="Retry job"
            onClick={() => retry.mutate({ jobId: job.id, queue })}
            size="icon-sm"
            variant="ghost"
          >
            <IconRefresh />
          </Button>
        ) : null}
        {state === "delayed" ? (
          <Button
            aria-label="Run job now"
            onClick={() => promote.mutate({ jobId: job.id, queue })}
            size="icon-sm"
            variant="ghost"
          >
            <IconPlayerTrackNext />
          </Button>
        ) : null}
        {state !== "active" ? (
          <Button
            aria-label="Remove job"
            onClick={() => remove.mutate({ jobId: job.id, queue })}
            size="icon-sm"
            variant="ghost"
          >
            <IconTrash className="text-destructive" />
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          nativeButton={false}
          render={<Link href="/admin/infra/queues" />}
          size="sm"
          variant="ghost"
        >
          <IconArrowLeft />
          All queues
        </Button>
        <h2 className="text-lg font-medium">{info?.label ?? queue}</h2>
        <span className="font-mono text-xs text-muted-foreground">
          {info?.name}
        </span>
      </div>

      <Tabs
        onValueChange={(value) => setState(value as QueueJobState)}
        value={state}
      >
        <TabsList>
          {STATES.map((s) => (
            <TabsTrigger className="capitalize" key={s} value={s}>
              {s}
              {info ? ` (${info.counts[s] ?? 0})` : ""}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="py-0">
        <CardContent className="px-0">
          {jobs.isPending ? (
            <Skeleton className="m-4 h-40" />
          ) : jobs.error ? (
            <QueryError
              message={jobs.error.message}
              onRetry={() => void jobs.refetch()}
            />
          ) : jobs.data.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              No {state} jobs.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4">Job</TableHead>
                  <TableHead className="hidden px-4 md:table-cell">
                    Attempts
                  </TableHead>
                  <TableHead className="px-4">
                    {state === "delayed" ? "Runs" : "Queued"}
                  </TableHead>
                  {state === "failed" ? (
                    <TableHead className="hidden px-4 lg:table-cell">
                      Reason
                    </TableHead>
                  ) : null}
                  <TableHead className="w-28 px-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.data.map((job) => (
                  <TableRow
                    className="cursor-pointer"
                    key={job.id}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button")) return
                      setSelected(job)
                    }}
                  >
                    <TableCell className="px-4">
                      <p className="max-w-64 truncate font-mono text-xs">
                        {job.id}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {job.name}
                      </p>
                    </TableCell>
                    <TableCell className="hidden px-4 tabular-nums md:table-cell">
                      {job.attemptsMade}
                    </TableCell>
                    <TableCell className="px-4 text-sm whitespace-nowrap">
                      {state === "delayed"
                        ? timeAgo(new Date(job.timestamp.getTime() + job.delay))
                        : timeAgo(job.timestamp)}
                    </TableCell>
                    {state === "failed" ? (
                      <TableCell className="hidden max-w-sm truncate px-4 text-xs text-destructive lg:table-cell">
                        {job.failedReason}
                      </TableCell>
                    ) : null}
                    <TableCell className="px-4">{jobActions(job)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Sheet
        onOpenChange={(open) => !open && setSelected(null)}
        open={!!selected}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg!">
          {selected ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-mono text-sm break-all">
                  {selected.id}
                </SheetTitle>
                <SheetDescription>{selected.name}</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-6 px-4 pb-6">
                <DetailList
                  items={[
                    {
                      label: "Queued",
                      value: formatDate(selected.timestamp, "PPpp"),
                    },
                    {
                      label: "Started",
                      value: selected.processedOn
                        ? formatDate(selected.processedOn, "PPpp")
                        : "—",
                    },
                    {
                      label: "Finished",
                      value: selected.finishedOn
                        ? formatDate(selected.finishedOn, "PPpp")
                        : "—",
                    },
                    { label: "Attempts", value: selected.attemptsMade },
                    {
                      label: "Delay",
                      value: selected.delay
                        ? `${Math.round(selected.delay / 1000)} s`
                        : "—",
                    },
                  ]}
                />
                {selected.failedReason ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Failure</p>
                    <p className="font-mono text-xs wrap-break-word text-destructive">
                      {selected.failedReason}
                    </p>
                  </div>
                ) : null}
                <div className="space-y-2">
                  <p className="text-sm font-medium">Data</p>
                  <JsonCodeBlock
                    contentClassName="max-h-80"
                    value={selected.data}
                  />
                </div>
                {selected.returnValue ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Result</p>
                    <JsonCodeBlock
                      contentClassName="max-h-80"
                      value={selected.returnValue}
                    />
                  </div>
                ) : null}
                {jobActions(selected)}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}
