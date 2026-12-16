import { Queue, createNodeRedisClient } from "bullmq"
import * as z from "zod"

import { getRedisClient } from "@/lib/redis"

export const TEMPLATE_BUILD_QUEUE_KEY = "cloud-template-build-queue"

let templateBuildQueue: Queue | null = null

export function getTemplateBuildQueue(): Queue {
  if (!templateBuildQueue) {
    const redis = getRedisClient()
    const connection = createNodeRedisClient(redis)

    templateBuildQueue = new Queue(TEMPLATE_BUILD_QUEUE_KEY, {
      connection,
      defaultJobOptions: {
        // A build is not safe to repeat blindly.
        attempts: 1,
        removeOnComplete: { age: 24 * 3600, count: 200 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    })
  }
  return templateBuildQueue
}

export const templateBuildJobSchema = z.object({ buildId: z.string() })

function jobId(buildId: string) {
  return `template-build-${buildId}`
}

export async function getTemplateBuildJobState(buildId: string) {
  const job = await getTemplateBuildQueue().getJob(jobId(buildId))
  return job ? await job.getState() : null
}

export async function addTemplateBuildJob(
  data: z.infer<typeof templateBuildJobSchema>,
) {
  const parsed = templateBuildJobSchema.parse(data)
  await getTemplateBuildQueue().add(TEMPLATE_BUILD_QUEUE_KEY, parsed, {
    jobId: jobId(parsed.buildId),
  })
}
