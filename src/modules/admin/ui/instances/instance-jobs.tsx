"use client"

import {
  IconAlertTriangle,
  IconClock,
  IconPlayerTrackNext,
  IconRefresh,
} from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"

import { ErrorDetail } from "@/components/query-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { ConfirmDialog } from "../shared/confirm-dialog"

export type InstanceJob =
  inferRouterOutputs<AppRouter>["admin"]["instance"]["jobs"][number]

const JOB_NAMES = {
  backup: "Backup",
  "delete-instance": "Deletion",
  "firewall-sync": "Firewall sync",
  "power-action": "Power action",
  provision: "Provisioning",
} satisfies Record<InstanceJob["queue"], string>

const POWER_ACTION_NAMES = {
  reboot: "Reboot",
  shutdown: "Shut down",
  start: "Start",
  stop: "Force stop",
} satisfies Record<NonNullable<InstanceJob["powerAction"]>, string>

function jobName(job: InstanceJob) {
  return job.powerAction
    ? POWER_ACTION_NAMES[job.powerAction]
    : JOB_NAMES[job.queue]
}

/** What the job is doing, e.g. "Provisioning failed 2 hours ago". */
function describeJob(job: InstanceJob) {
  const name = jobName(job)

  if (job.state === "failed") {
    return job.failedAt
      ? `${name} failed ${timeAgo(job.failedAt)}`
      : `${name} failed`
  }
  if (job.state === "delayed") {
    return job.queue === "delete-instance"
      ? `${name} ${timeAgo(new Date(job.queuedAt.getTime() + job.delayMs))}`
      : `${name} will be tried again`
  }
  return job.queuePaused
    ? `${name} waiting, queue is paused`
    : `${name} waiting, ${job.ahead} ahead`
}

function actionLabel(job: InstanceJob) {
  if (job.action === "retry") return "Retry"
  if (job.action === "run-next") return "Run next"
  return job.queue === "delete-instance" ? "Delete now" : "Run now"
}

/** A shorter `describeJob` for the table, where width is scarce. */
function summarizeJob(job: InstanceJob) {
  if (job.state === "failed") return `${jobName(job)} failed`
  if (job.state === "waiting") {
    return job.queuePaused ? "Queue is paused" : `${job.ahead} ahead in queue`
  }
  return describeJob(job)
}

/** Leaves out jobs that are running or about to: the status says so already. */
function needsAttention(job: InstanceJob) {
  return job.action !== null || (job.state === "waiting" && job.queuePaused)
}

function getConfirm(job: InstanceJob, hostname: string) {
  if (job.action === "promote" && job.queue === "delete-instance") {
    return {
      confirmLabel: "Delete now",
      confirmText: hostname,
      description:
        "This skips the rest of the deletion grace period. The VM and its disk are destroyed in Proxmox as soon as the queue gets to it.",
      title: `Delete ${hostname} now?`,
    }
  }
  if (job.action === "retry" && job.powerAction === "stop") {
    return {
      confirmLabel: "Force stop",
      description: `This pulls the plug on ${hostname}, like holding the power button. Unsaved data in the guest is lost.`,
      title: "Force stop instance?",
    }
  }
  return null
}

function useRunJob() {
  const utils = api.useUtils()
  return api.admin.instance.runJob.useMutation({
    // Also after an error: it usually means the job has moved on.
    onSettled: () =>
      Promise.all([
        utils.admin.instance.invalidate(),
        utils.admin.infra.invalidate(),
        utils.admin.overview.invalidate(),
      ]),
  })
}

function JobAction({
  hostname,
  job,
  run,
}: {
  hostname: string
  job: InstanceJob
  run: ReturnType<typeof useRunJob>
}) {
  const [confirming, setConfirming] = React.useState(false)
  const { action } = job

  if (!action) {
    return (
      <Button
        nativeButton={false}
        render={<Link href={`/admin/infra/queues/${job.queue}` as Route} />}
        size="xs"
        variant="outline"
      >
        Open queue
      </Button>
    )
  }

  const confirm = getConfirm(job, hostname)
  const label = actionLabel(job)

  function start(next: NonNullable<InstanceJob["action"]>) {
    run.mutate(
      {
        action: next,
        id: job.instanceId,
        jobId: job.jobId,
        queue: job.queue,
      },
      { onSuccess: () => setConfirming(false) },
    )
  }

  return (
    <>
      <Button
        aria-label={`${label}: ${jobName(job)} of ${hostname}`}
        disabled={run.isPending}
        onClick={() => {
          run.reset()
          if (confirm) setConfirming(true)
          else start(action)
        }}
        size="xs"
        variant="outline"
      >
        {run.isPending ? (
          <Spinner />
        ) : action === "retry" ? (
          <IconRefresh />
        ) : (
          <IconPlayerTrackNext />
        )}
        {label}
      </Button>
      {confirm ? (
        <ConfirmDialog
          {...confirm}
          destructive
          error={run.error?.message}
          onConfirm={() => start(action)}
          onOpenChange={setConfirming}
          open={confirming}
          pending={run.isPending}
        />
      ) : null}
    </>
  )
}

function JobLine({ hostname, job }: { hostname: string; job: InstanceJob }) {
  const run = useRunJob()

  return (
    <div className="max-w-44 whitespace-normal xl:max-w-none xl:whitespace-nowrap">
      <div className="flex flex-col items-start gap-1 xl:flex-row xl:items-center xl:gap-2">
        <Tooltip>
          <TooltipTrigger
            className={cn(
              "text-left text-xs underline decoration-dotted underline-offset-3",
              job.state === "failed"
                ? "text-destructive"
                : "text-muted-foreground",
            )}
            type="button"
          >
            {summarizeJob(job)}
          </TooltipTrigger>
          <TooltipContent className="flex-col items-start">
            <p>{describeJob(job)}</p>
            {job.failedReason ? (
              <p className="line-clamp-6 wrap-anywhere">{job.failedReason}</p>
            ) : null}
          </TooltipContent>
        </Tooltip>
        <JobAction hostname={hostname} job={job} run={run} />
      </div>
      {run.error ? (
        <p
          className="mt-1 max-w-64 text-xs whitespace-normal text-destructive"
          role="alert"
        >
          {run.error.message}
        </p>
      ) : null}
    </div>
  )
}

/** The instance's stuck or postponed jobs, below its status in the list. */
export function InstanceJobLines({
  hostname,
  jobs,
}: {
  hostname: string
  jobs: InstanceJob[]
}) {
  const visible = jobs.filter(needsAttention)
  if (visible.length === 0) return null

  return (
    <div className="mt-1 flex flex-col gap-2">
      {visible.map((job) => (
        <JobLine
          hostname={hostname}
          job={job}
          key={`${job.queue}:${job.jobId}`}
        />
      ))}
    </div>
  )
}

function JobAlert({ hostname, job }: { hostname: string; job: InstanceJob }) {
  const run = useRunJob()
  const failed = job.state === "failed"

  return (
    <Alert variant={failed ? "destructive" : "default"}>
      {failed ? <IconAlertTriangle /> : <IconClock />}
      <AlertTitle>{describeJob(job)}</AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
        {job.failedReason ? <ErrorDetail message={job.failedReason} /> : null}
        <JobAction hostname={hostname} job={job} run={run} />
        {run.error ? (
          <p className="text-destructive" role="alert">
            {run.error.message}
          </p>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

/** The same jobs on the instance's own page, with the full error. */
export function InstanceJobAlerts({
  hostname,
  jobs,
}: {
  hostname: string
  jobs: InstanceJob[]
}) {
  return jobs
    .filter(needsAttention)
    .map((job) => (
      <JobAlert
        hostname={hostname}
        job={job}
        key={`${job.queue}:${job.jobId}`}
      />
    ))
}

/** Shown when the queues can't be read; the instances themselves still load. */
export function InstanceJobsError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <Alert variant="warning">
      <IconAlertTriangle />
      <AlertTitle>Couldn&apos;t check the job queues</AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
        <p>
          This is a problem on our side. Failed and waiting jobs may be missing
          or out of date.
        </p>
        <ErrorDetail message={message} />
        <Button onClick={onRetry} size="xs" variant="outline">
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  )
}
