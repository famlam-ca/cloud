import { Queue, createNodeRedisClient } from "bullmq"
import * as z from "zod"

import { getRedisClient } from "@/lib/redis"

export const SECURITY_GROUP_SYNC_QUEUE_KEY = "security-group-sync"

/** How long rule edits are collected before one sync job runs. */
const SECURITY_GROUP_SYNC_DEBOUNCE_MS = 1000

let securityGroupSyncQueue: Queue | null = null

export function getSecurityGroupSyncQueue(): Queue {
  if (!securityGroupSyncQueue) {
    const redis = getRedisClient()
    const connection = createNodeRedisClient(redis)

    securityGroupSyncQueue = new Queue(SECURITY_GROUP_SYNC_QUEUE_KEY, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { delay: 2000, type: "exponential" },
        removeOnComplete: { age: 3600, count: 1000 },
        removeOnFail: { age: 24 * 3600 },
      },
    })
  }
  return securityGroupSyncQueue
}

/**
 * Brings one Proxmox security group in line with the database. The worker
 * decides what to do from the row: sync its rules, or delete the Proxmox group
 * when the row is gone. `pveName` and `organizationId` are carried so a
 * deleted group can still be cleaned up.
 */
export const securityGroupSyncJobSchema = z.object({
  organizationId: z.string(),
  pveName: z.string(),
  securityGroupId: z.string(),
})

export type SecurityGroupSyncJob = z.infer<typeof securityGroupSyncJobSchema>

export function securityGroupSyncDeduplicationId(pveName: string) {
  return `${SECURITY_GROUP_SYNC_QUEUE_KEY}-${pveName}`
}

/**
 * Queues one sync of the group. Like the instance firewall sync: no static
 * `jobId` (it would swallow every add after the first completed job), a
 * delayed job is pushed back by further edits (`reschedule`), and an edit
 * made while a sync runs gets exactly one follow-up job (`keepLastIfActive`).
 */
export async function addSecurityGroupSyncJob(data: SecurityGroupSyncJob) {
  const parsed = securityGroupSyncJobSchema.parse(data)

  const job = await getSecurityGroupSyncQueue().add(
    SECURITY_GROUP_SYNC_QUEUE_KEY,
    parsed,
    {
      deduplication: {
        id: securityGroupSyncDeduplicationId(parsed.pveName),
        keepLastIfActive: true,
        reschedule: true,
      },
      delay: SECURITY_GROUP_SYNC_DEBOUNCE_MS,
    },
  )

  return { jobId: job.id }
}

/** Whether another sync of the group is queued behind `jobId`. */
export async function hasFollowUpSecurityGroupSync(
  pveName: string,
  jobId: string | undefined,
) {
  const current = await getSecurityGroupSyncQueue().getDeduplicationJobId(
    securityGroupSyncDeduplicationId(pveName),
  )
  return current !== null && current !== jobId
}
