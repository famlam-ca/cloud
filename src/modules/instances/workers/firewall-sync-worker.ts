import type { Job } from "bullmq"
import { Worker, createNodeRedisClient } from "bullmq"
import { eq } from "drizzle-orm"

import { env } from "@/env"
import { getProxmoxClient } from "@/lib/proxmox"
import { getRedisClient } from "@/lib/redis"
import { logActivity } from "@/modules/activity/services/activity"
import { composeInstanceRules } from "@/modules/instances/helpers/firewall-order"
import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import { listAttachedSecurityGroupRefs } from "@/modules/instances/queries/firewall"
import {
  FIREWALL_SYNC_QUEUE_KEY,
  firewallSyncJobSchema,
  hasFollowUpFirewallSync,
} from "@/modules/instances/queues/firewall-sync-queue"
import {
  buildOperatorRules,
  buildPlatformRules,
  replaceProxmoxRules,
  toProxmoxRules,
} from "@/modules/instances/services/firewall"
import { reconcileFirewallAddresses } from "@/modules/instances/services/firewall-address"
import { db } from "@/server/db"
import { instanceTable } from "@/server/db/schema"

const redis = getRedisClient()
const connection = createNodeRedisClient(redis)
const proxmox = getProxmoxClient()

const firewallSyncWorker = new Worker(
  FIREWALL_SYNC_QUEUE_KEY,
  async (job: Job): Promise<void> => {
    const { instanceId } = firewallSyncJobSchema.parse(job.data)

    const instance = await db.query.instanceTable.findFirst({
      where: (i, { eq }) => eq(i.id, instanceId),
    })

    if (!instance) return

    try {
      const queriedRules = await db.query.instanceFirewallRuleTable.findMany({
        orderBy: (i, { asc }) => asc(i.priority),
        where: (i, { eq }) => eq(i.instanceId, instanceId),
      })

      for (const rule of queriedRules) {
        if (rule.sourceType === "cidr" && rule.sourceCidr) {
          const error = validateSourcePair(rule.sourceType, rule.sourceCidr)
          if (error) {
            throw new Error(
              `Rule "${rule.comment || rule.id}" has an invalid CIDR: ${error}`,
            )
          }
        }
      }

      const operatorRules = buildOperatorRules(env.PLATFORM_ADMIN_CIDR)
      const platformRules = buildPlatformRules({
        internetAccess: instance.internetAccess,
        organizationId: instance.organizationId,
        subnetCidr: env.CLOUD_NETWORK_CIDR,
      })

      const userRules = queriedRules.flatMap((rule) =>
        toProxmoxRules(rule, { organizationId: instance.organizationId }),
      )

      await replaceProxmoxRules(proxmox, {
        operatorRules,
        rules: composeInstanceRules({
          groups: await listAttachedSecurityGroupRefs(instanceId),
          instanceRules: userRules,
          operatorRules,
          platformRules,
        }),
        vmid: instance.pveVmid,
      })
    } catch (error) {
      throw new Error(
        `Failed to sync firewall rules for instance ${instanceId}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      )
    }
  },
  {
    autorun: false,
    concurrency: 1,
    connection,
    limiter: { duration: 1000, max: 1 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 24 * 3600 },
  },
)

firewallSyncWorker.on("completed", async (job) => {
  console.info("Firewall sync job completed:", job.id, job.returnvalue)

  if (!job?.data.instanceId) return

  // A follow-up job carries newer edits; the instance stays pending until it ran.
  if (await hasFollowUpFirewallSync(job.data.instanceId, job.id)) return

  const [instance] = await db
    .update(instanceTable)
    .set({
      firewallSyncedAt: new Date(),
      firewallSyncError: null,
      firewallSyncStatus: "synced",
    })
    .where(eq(instanceTable.id, job.data.instanceId))
    .returning()

  if (!instance) return
})

firewallSyncWorker.on("failed", async (job, error) => {
  console.error("Firewall sync job failed:", job?.id, error)

  if (!job?.data.instanceId) return

  const maxAttempts = job.opts.attempts ?? 1
  const isFinalAttempt = job.attemptsMade >= maxAttempts

  if (!isFinalAttempt) return

  const [instance] = await db
    .update(instanceTable)
    .set({
      firewallSyncError:
        error instanceof Error ? error.message : "Unknown error",
      firewallSyncStatus: "failed",
    })
    .where(eq(instanceTable.id, job.data.instanceId))
    .returning()

  if (!instance) return

  await logActivity(db, "firewall_sync_failed", {
    actorType: "system",
    channel: "worker",
    metadata: { error: error?.message ?? "Unknown error" },
    organizationId: instance.organizationId,
    referenceId: instance.id,
    referenceType: "instance",
  })
})

void firewallSyncWorker.run()

reconcileFirewallAddresses(proxmox)
  .then(({ failed, synced }) =>
    console.info(
      `Firewall addresses reconciled (${synced} synced, ${failed} failed)`,
    ),
  )
  .catch((error) =>
    console.error("Failed to reconcile firewall addresses", error),
  )
