import type { QueueSlug } from "@/modules/admin/queues/registry"
import { canRequestPowerAction } from "@/modules/instances/helpers/status"
import type {
  InstancePowerActionEnum,
  InstanceStatusEnum,
} from "@/modules/instances/schemas/instance"

/** The queues whose jobs belong to one instance. */
export const INSTANCE_JOB_QUEUES = [
  "backup",
  "delete-instance",
  "firewall-sync",
  "power-action",
  "provision",
] as const satisfies QueueSlug[]

export type InstanceJobQueue = (typeof INSTANCE_JOB_QUEUES)[number]

export const INSTANCE_JOB_STATES = [
  "active",
  "delayed",
  "failed",
  "waiting",
] as const

export type InstanceJobState = (typeof INSTANCE_JOB_STATES)[number]

/**
 * - `retry`: queue a failed job again.
 * - `promote`: run a delayed job without waiting for its time.
 * - `run-next`: move a waiting job to the front of its queue.
 */
export const INSTANCE_JOB_ACTIONS = ["promote", "retry", "run-next"] as const

export type InstanceJobAction = (typeof INSTANCE_JOB_ACTIONS)[number]

/** A delay this short (debounce, retry backoff) is over before anyone clicks. */
const SHORT_DELAY_MS = 10_000

export type QueuedInstanceJob = {
  /** Jobs that run before this one, including the one running now. */
  ahead: number
  attemptsMade: number
  delayMs: number
  failedAt: Date | null
  failedReason: string | null
  instanceId: string
  /** Whether the job is first among the waiting jobs. */
  isFirst: boolean
  jobId: string
  powerAction: InstancePowerActionEnum | null
  queue: InstanceJobQueue
  queuedAt: Date
  queuePaused: boolean
  state: InstanceJobState
}

export type JobInstance = {
  backupEnabled: boolean
  backupLastStatus: string | null
  deletedAt: Date | null
  firewallSyncStatus: string
  status: InstanceStatusEnum
}

/** A backup waiting for its nightly slot: a schedule, not something stuck. */
export function isScheduledBackup(
  job: Pick<QueuedInstanceJob, "attemptsMade" | "queue" | "state">,
) {
  return (
    job.queue === "backup" && job.state === "delayed" && job.attemptsMade === 0
  )
}

/**
 * Whether running a failed job again still makes sense. Failed jobs stay in
 * Redis for a day or longer, so the instance may have moved on since: retrying
 * an old provisioning job on a deleted instance would bring its VM back.
 */
function isWorthRetrying(
  instance: JobInstance,
  job: QueuedInstanceJob,
  lastPowerRequestAt: Date | null,
) {
  switch (job.queue) {
    case "backup":
      return (
        instance.backupEnabled &&
        instance.backupLastStatus === "failed" &&
        (instance.status === "running" || instance.status === "stopped")
      )
    case "delete-instance":
      return true
    case "firewall-sync":
      return instance.firewallSyncStatus === "failed"
    case "power-action":
      return (
        job.powerAction !== null &&
        canRequestPowerAction(instance.status, job.powerAction) &&
        // Someone already asked for something else after this failed.
        !(
          job.failedAt &&
          lastPowerRequestAt &&
          lastPowerRequestAt > job.failedAt
        )
      )
    case "provision":
      return instance.status === "failed"
    default:
      return job.queue satisfies never
  }
}

function getAction(job: QueuedInstanceJob): InstanceJobAction | null {
  switch (job.state) {
    case "active":
      return null
    case "delayed":
      return job.delayMs > SHORT_DELAY_MS ? "promote" : null
    case "failed":
      return "retry"
    case "waiting":
      // Order changes nothing while the queue is paused.
      return job.isFirst || job.queuePaused ? null : "run-next"
    default:
      return job.state satisfies never
  }
}

/**
 * The jobs that still matter for one instance, with what can be done about
 * each. Every unfinished job is kept. Of the failed ones only the latest per
 * queue is, and only when retrying it is still safe and useful.
 */
export function pickInstanceJobs(
  instance: JobInstance,
  jobs: QueuedInstanceJob[],
  lastPowerRequestAt: Date | null,
) {
  if (instance.status === "deleted") return []

  const relevant = jobs.filter(
    (job) =>
      !isScheduledBackup(job) &&
      // A deleted instance only has its deletion left to do, and the other way
      // around.
      (job.queue === "delete-instance") === (instance.deletedAt !== null),
  )

  return INSTANCE_JOB_QUEUES.flatMap((queue) => {
    const inQueue = relevant.filter((job) => job.queue === queue)
    const unfinished = inQueue.filter((job) => job.state !== "failed")
    if (unfinished.length > 0) return unfinished

    const latest = inQueue.toSorted(
      (a, b) =>
        (b.failedAt ?? b.queuedAt).getTime() -
        (a.failedAt ?? a.queuedAt).getTime(),
    )[0]
    return latest && isWorthRetrying(instance, latest, lastPowerRequestAt)
      ? [latest]
      : []
  }).map((job) => ({ ...job, action: getAction(job) }))
}
