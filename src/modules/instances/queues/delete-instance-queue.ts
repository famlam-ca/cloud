import type { Job } from "bullmq"
import { Queue, createNodeRedisClient } from "bullmq"
import * as z from "zod"

import { env } from "@/env"
import { getRedisClient } from "@/lib/redis"
import { getPlatformSetting } from "@/modules/platform-settings/services/platform-setting"

export const DELETE_INSTANCE_QUEUE_KEY = "cloud-delete-instance-queue"
const DAY_MS = 24 * 60 * 60 * 1000

let deleteInstanceQueue: Queue | null = null

export function getDeleteInstanceQueue(): Queue {
  if (!deleteInstanceQueue) {
    const redis = getRedisClient()
    const connection = createNodeRedisClient(redis)

    deleteInstanceQueue = new Queue(DELETE_INSTANCE_QUEUE_KEY, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { delay: 2000, type: "exponential" },
        removeOnComplete: { age: 3600, count: 1000 },
        // Kept until an operator retries or removes it: a deletion can't be
        // requested twice, so the job is all that can still clean up.
        removeOnFail: false,
      },
    })
  }
  return deleteInstanceQueue
}

export const deleteInstanceJobSchema = z.object({
  /**
   * What the worker needs once the instance's row is gone, which happens when
   * its organization is deleted first.
   */
  detached: z
    .object({
      hostname: z.string(),
      ipAllocationIds: z.array(z.string()),
      organizationId: z.string(),
      pveVmid: z.number(),
    })
    .optional(),
  instanceId: z.string(),
})

type DetachedDeleteInstanceJob = Required<
  z.infer<typeof deleteInstanceJobSchema>
>

function deleteInstanceJobId(instanceId: string) {
  return `delete-${instanceId}-job`
}

export async function addDeleteInstanceJob(data: {
  instanceId: string
}): Promise<{ jobId: Job["id"] }> {
  const jobId = deleteInstanceJobId(data.instanceId)

  // The grace period is read when the job is queued, so changing the setting
  // only affects deletions requested afterwards.
  const graceDays =
    env.NODE_ENV === "production"
      ? await getPlatformSetting("instances.deletionGraceDays")
      : 0

  const deleteInstanceJob = await getDeleteInstanceQueue().add(
    DELETE_INSTANCE_QUEUE_KEY,
    data,
    { deduplication: { id: jobId }, delay: graceDays * DAY_MS, jobId },
  )

  return { jobId: deleteInstanceJob.id }
}

/**
 * Lets a requested deletion finish without the instance's row. A waiting job
 * keeps its schedule. One that failed, or was removed from the queue, is past
 * its grace period and runs now: nothing else would clean up after it.
 */
export async function detachDeleteInstanceJob(
  data: DetachedDeleteInstanceJob,
): Promise<void> {
  const queue = getDeleteInstanceQueue()
  const jobId = deleteInstanceJobId(data.instanceId)

  const job = await queue.getJob(jobId)
  if (!job) {
    await queue.add(DELETE_INSTANCE_QUEUE_KEY, data, { jobId })
    return
  }

  await job.updateData(data)
  if ((await job.getState()) === "failed") {
    await job.retry("failed", { resetAttemptsMade: true })
  }
}

/** Whether a deletion whose row is gone still has to release this address. */
export async function isHeldByDetachedDeletion(
  ipAllocationId: string,
): Promise<boolean> {
  const jobs = await getDeleteInstanceQueue().getJobs([
    "active",
    "delayed",
    "failed",
    "waiting",
  ])
  return jobs.some((job) =>
    deleteInstanceJobSchema
      .safeParse(job?.data)
      .data?.detached?.ipAllocationIds.includes(ipAllocationId),
  )
}
