import { Queue, createNodeRedisClient } from "bullmq"
import * as z from "zod"

import { getRedisClient } from "@/lib/redis"

export const BACKUP_QUEUE_KEY = "instance-backup-queue"

// Daily at 2 am. The worker runs one backup at a time, so instances that share
// this schedule simply queue up behind each other.
const BACKUP_CRON = "0 2 * * *"
const BACKUP_TIMEZONE = "America/Vancouver"

let backupQueue: Queue | null = null

export function getBackupQueue(): Queue {
  if (!backupQueue) {
    const redis = getRedisClient()
    const connection = createNodeRedisClient(redis)

    backupQueue = new Queue(BACKUP_QUEUE_KEY, {
      connection,
      defaultJobOptions: {
        // vzdump failures are often transient (storage busy, guest lock), but
        // a retry right away would hit the same lock, so wait a while.
        attempts: 2,
        backoff: { delay: 5 * 60 * 1000, type: "fixed" },
        removeOnComplete: { age: 24 * 3600, count: 1000 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    })
  }
  return backupQueue
}

export const backupJobSchema = z.object({
  instanceId: z.uuid(),
})

/** One scheduler per instance, with a deterministic id so upserts are idempotent. */
export function backupSchedulerId(instanceId: string): string {
  return `backup:${instanceId}`
}

export async function upsertBackupScheduler(
  data: z.infer<typeof backupJobSchema>,
): Promise<void> {
  const parsed = backupJobSchema.parse(data)

  await getBackupQueue().upsertJobScheduler(
    backupSchedulerId(parsed.instanceId),
    { pattern: BACKUP_CRON, tz: BACKUP_TIMEZONE },
    { data: parsed, name: BACKUP_QUEUE_KEY },
  )
}

export async function removeBackupScheduler(instanceId: string): Promise<void> {
  await getBackupQueue().removeJobScheduler(backupSchedulerId(instanceId))
}

/** When the instance's scheduler fires next, or `null` without a scheduler. */
export async function getNextScheduledBackupAt(
  instanceId: string,
): Promise<Date | null> {
  const scheduler = await getBackupQueue().getJobScheduler(
    backupSchedulerId(instanceId),
  )
  return scheduler?.next ? new Date(scheduler.next) : null
}

export type PendingBackupState = "queued" | "running"

/**
 * Whether a backup of the instance is currently running or waiting for the
 * worker. The scheduler's next run sits in `delayed` and is not counted.
 */
export async function getPendingBackupState(
  instanceId: string,
): Promise<PendingBackupState | null> {
  const queue = getBackupQueue()
  const [active, waiting] = await Promise.all([
    queue.getActive(),
    queue.getJobs(["waiting", "prioritized", "waiting-children"]),
  ])

  const isForInstance = (job: { data?: unknown } | undefined) =>
    backupJobSchema.safeParse(job?.data).data?.instanceId === instanceId

  if (active.some(isForInstance)) return "running"
  if (waiting.some(isForInstance)) return "queued"
  return null
}

/**
 * Queues a one-off backup outside the schedule. No static job id: a repeat
 * request while one is still waiting simply runs twice, which is harmless and
 * avoids BullMQ swallowing later requests after the first completes.
 */
export async function addBackupNowJob(
  data: z.infer<typeof backupJobSchema>,
): Promise<{ jobId: string | undefined }> {
  const parsed = backupJobSchema.parse(data)

  const job = await getBackupQueue().add(BACKUP_QUEUE_KEY, parsed, {
    attempts: 1,
  })

  return { jobId: job.id }
}
