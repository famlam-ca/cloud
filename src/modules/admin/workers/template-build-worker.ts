import type { Job } from "bullmq"
import { Worker, createNodeRedisClient } from "bullmq"

import { getRedisClient } from "@/lib/redis"
import { db } from "@/server/db"

import {
  TEMPLATE_BUILD_QUEUE_KEY,
  templateBuildJobSchema,
} from "../queues/template-build-queue"
import { failTemplateBuild, runTemplateBuild } from "../services/template-build"

const redis = getRedisClient()
const connection = createNodeRedisClient(redis)

const templateBuildWorker = new Worker(
  TEMPLATE_BUILD_QUEUE_KEY,
  async (job: Job) => {
    const { buildId } = templateBuildJobSchema.parse(job.data)
    await runTemplateBuild(db, buildId)
    return { buildId }
  },
  {
    autorun: false,
    concurrency: 1,
    connection,
    maxStalledCount: 0,
    removeOnComplete: { age: 24 * 3600, count: 200 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
)

templateBuildWorker.on("failed", async (job, error) => {
  console.error("Template build job failed:", job?.id, error)
  const parsed = templateBuildJobSchema.safeParse(job?.data)
  if (!parsed.success) return
  await failTemplateBuild(
    db,
    parsed.data.buildId,
    error?.message ?? "Unknown error",
  )
})

void templateBuildWorker.run()
