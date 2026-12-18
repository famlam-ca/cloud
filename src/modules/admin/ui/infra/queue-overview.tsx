"use client"

import {
  IconAlertTriangle,
  IconPlayerPause,
  IconPlayerPlay,
} from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"

import { QueryError } from "@/components/query-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Spinner } from "@/components/ui/spinner"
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
    async onSuccess() {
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
                {pause.isPending && pause.variables.queue === queue.slug ? (
                  <Spinner />
                ) : queue.paused ? (
                  <IconPlayerPlay />
                ) : (
                  <IconPlayerPause />
                )}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="@container">
            {pause.isError && pause.variables.queue === queue.slug ? (
              <Alert className="mb-4" variant="destructive">
                <IconAlertTriangle />
                <AlertTitle>
                  {pause.variables.paused
                    ? `Couldn't pause ${queue.label}`
                    : `Couldn't resume ${queue.label}`}
                </AlertTitle>
                <AlertDescription className="wrap-anywhere">
                  {pause.error.message}
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="grid grid-cols-3 gap-2 text-center @sm:grid-cols-5">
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
