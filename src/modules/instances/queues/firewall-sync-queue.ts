import { Queue, createNodeRedisClient } from "bullmq"
import * as z from "zod"

import { getRedisClient } from "@/lib/redis"

export const FIREWALL_SYNC_QUEUE_KEY = "firewall-sync"

/** How long edits are collected before one sync job runs. */
const FIREWALL_SYNC_DEBOUNCE_MS = 500

let firewallSyncQueue: Queue | null = null

export function getFirewallSyncQueue(): Queue {
  if (!firewallSyncQueue) {
    const redis = getRedisClient()
    const connection = createNodeRedisClient(redis)

    firewallSyncQueue = new Queue(FIREWALL_SYNC_QUEUE_KEY, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { delay: 2000, type: "exponential" },
        removeOnComplete: { age: 3600, count: 1000 },
        removeOnFail: { age: 24 * 3600 },
      },
    })
  }
  return firewallSyncQueue
}

export const firewallSyncJobSchema = z.object({
  instanceId: z.uuid(),
})

export function firewallSyncDeduplicationId(instanceId: string) {
  return `${FIREWALL_SYNC_QUEUE_KEY}-${instanceId}`
}

/**
 * Queues one sync of the instance's firewall.
 * A static id would ignore every later add once the first job completed.
 *
 * - While a job is still delayed, further adds push its delay back
 *   (`reschedule`), so a burst of edits becomes one sync.
 * - While a job is active, one follow-up is kept (`keepLastIfActive`), so an
 *   edit made during a running sync is not lost.
 */
export async function addFirewallSyncJob(
  data: z.infer<typeof firewallSyncJobSchema>,
) {
  const parsed = firewallSyncJobSchema.parse(data)

  const job = await getFirewallSyncQueue().add(
    FIREWALL_SYNC_QUEUE_KEY,
    parsed,
    {
      deduplication: {
        id: firewallSyncDeduplicationId(parsed.instanceId),
        keepLastIfActive: true,
        reschedule: true,
      },
      delay: FIREWALL_SYNC_DEBOUNCE_MS,
    },
  )

  return { jobId: job.id }
}

/**
 * Whether another sync for the instance is queued behind `jobId`. Used when a
 * job finishes, so the instance is not shown as synced while a follow-up that
 * carries newer edits still has to run.
 */
export async function hasFollowUpFirewallSync(
  instanceId: string,
  jobId: string | undefined,
) {
  const current = await getFirewallSyncQueue().getDeduplicationJobId(
    firewallSyncDeduplicationId(instanceId),
  )
  return current !== null && current !== jobId
}
