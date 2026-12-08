import type { Job } from "bullmq"
import { Queue, createNodeRedisClient } from "bullmq"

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
        removeOnFail: { age: 24 * 3600 },
      },
    })
  }
  return deleteInstanceQueue
}

export async function addDeleteInstanceJob(data: {
  instanceId: string
}): Promise<{ jobId: Job["id"] }> {
  const jobId = `delete-${data.instanceId}-job`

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
