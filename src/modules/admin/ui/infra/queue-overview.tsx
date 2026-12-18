"use client"

import { IconPlayerPause, IconPlayerPlay } from "@tabler/icons-react"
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
import { api } from "@/lib/api/client"

import { CardsSkeleton } from "../shared/query-states"

const STATE_LABELS = {
  active: "Active",
  completed: "Completed",
  delayed: "Delayed",
  failed: "Failed",
  waiting: "Waiting",
} as const

export function QueueOverview() {
  const utils = api.useUtils()
  const query = api.admin.infra.queues.useQuery(undefined, {
    refetchInterval: 5000,
    retry: false,
  })

  const pause = api.admin.infra.pauseQueue.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess(data) {
      toast.success(data.paused ? "Queue paused" : "Queue resumed")
      await utils.admin.infra.queues.invalidate()
    },
  })

  if (query.isPending) return <CardsSkeleton count={6} />
  if (query.error) {
    return (
      <QueryError
        message={query.error.message}
        onRetry={() => void query.refetch()}
        title="Redis is unreachable"
      />
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {query.data.map((queue) => (
        <Card key={queue.slug}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Link
                className="hover:underline"
                href={`/admin/infra/queues/${queue.slug}` as Route}
              >
                {queue.label}
              </Link>
              {queue.paused ? <Badge variant="warning">Paused</Badge> : null}
            </CardTitle>
            <CardDescription>{queue.description}</CardDescription>
            <CardAction>
              <Button
                aria-label={
                  queue.paused
                    ? `Resume ${queue.label}`
                    : `Pause ${queue.label}`
                }
                disabled={pause.isPending}
                onClick={() =>
                  pause.mutate({ paused: !queue.paused, queue: queue.slug })
                }
                size="icon-sm"
                variant="outline"
              >
                {queue.paused ? <IconPlayerPlay /> : <IconPlayerPause />}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-5 gap-2 text-center">
              {(Object.keys(STATE_LABELS) as (keyof typeof STATE_LABELS)[]).map(
                (state) => {
                  const count = queue.counts[state] ?? 0
                  return (
                    <Link
                      className="flex flex-col py-2 hover:bg-muted/60"
                      href={
                        `/admin/infra/queues/${queue.slug}?state=${state}` as Route
                      }
                      key={state}
                    >
                      <span
                        className={
                          state === "failed" && count > 0
                            ? "text-xl font-medium text-destructive tabular-nums"
                            : "text-xl font-medium tabular-nums"
                        }
                      >
                        {count}
                      </span>
                      <span className="text-[0.65rem] tracking-wider text-muted-foreground uppercase">
                        {STATE_LABELS[state]}
                      </span>
                    </Link>
                  )
                },
              )}
            </div>
            <p className="mt-3 font-mono text-[0.65rem] text-muted-foreground">
              {queue.name}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
