import { Queue, createNodeRedisClient } from "bullmq"

import { getRedisClient } from "@/lib/redis"

export const CLEANUP_ACTIVITY_QUEUE_KEY = "cleanup-activity-queue"
const PATTERN = "0 4 * * *" // Daily at 4 am

let cleanupActivityQueue: Queue | null = null

export function getCleanupActivityQueue(): Queue {
  if (!cleanupActivityQueue) {
    const redis = getRedisClient()
    const connection = createNodeRedisClient(redis)

    cleanupActivityQueue = new Queue(CLEANUP_ACTIVITY_QUEUE_KEY, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { delay: 2000, type: "exponential" },
        removeOnComplete: { age: 3600, count: 1000 },
        removeOnFail: { age: 24 * 3600 },
      },
    })

    cleanupActivityQueue
      .upsertJobScheduler(CLEANUP_ACTIVITY_QUEUE_KEY, {
        pattern: PATTERN,
        tz: "America/Vancouver",
      })
      .catch((err) =>
        console.error("Failed to register cleanup scheduler", err),
      )
  }
  return cleanupActivityQueue
}

/** Runs the activity cleanup right away instead of waiting for 4 am. */
export async function addCleanupActivityNowJob() {
  const job = await getCleanupActivityQueue().add(
    CLEANUP_ACTIVITY_QUEUE_KEY,
    {},
  )
  return { jobId: job.id }
}
