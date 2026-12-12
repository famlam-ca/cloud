import type { Job } from "bullmq"
import { Worker, createNodeRedisClient } from "bullmq"
import { eq } from "drizzle-orm"

import { getProxmoxClient } from "@/lib/proxmox"
import { getRedisClient } from "@/lib/redis"
import { logActivity } from "@/modules/activity/services/activity"
import {
  SECURITY_GROUP_SYNC_QUEUE_KEY,
  hasFollowUpSecurityGroupSync,
  securityGroupSyncJobSchema,
} from "@/modules/security-groups/queues/security-group-sync-queue"
import {
  deleteProxmoxSecurityGroup,
  syncProxmoxSecurityGroup,
} from "@/modules/security-groups/services/proxmox-group"
import { db } from "@/server/db"
import { securityGroupTable } from "@/server/db/schema"

const redis = getRedisClient()
const connection = createNodeRedisClient(redis)
const proxmox = getProxmoxClient()

const securityGroupSyncWorker = new Worker(
  SECURITY_GROUP_SYNC_QUEUE_KEY,
  async (job: Job): Promise<{ action: "deleted" | "synced" }> => {
    const data = securityGroupSyncJobSchema.parse(job.data)

    const group = await db.query.securityGroupTable.findFirst({
      columns: { id: true, organizationId: true, pveName: true },
      where: (g, { eq }) => eq(g.id, data.securityGroupId),
    })

    try {
      if (!group) {
        await deleteProxmoxSecurityGroup(proxmox, data.pveName)
        return { action: "deleted" }
      }

      const rules = await db.query.securityGroupRuleTable.findMany({
        orderBy: (r, { asc }) => asc(r.priority),
        where: (r, { eq }) => eq(r.securityGroupId, group.id),
      })

      await syncProxmoxSecurityGroup(proxmox, {
        organizationId: group.organizationId,
        pveName: group.pveName,
        rules,
        securityGroupId: group.id,
      })
      return { action: "synced" }
    } catch (error) {
      throw new Error(
        `Failed to sync security group ${data.pveName}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      )
    }
  },
  {
    autorun: false,
    // One at a time: every security group lives in the cluster firewall file.
    concurrency: 1,
    connection,
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 24 * 3600 },
  },
)

securityGroupSyncWorker.on("completed", async (job) => {
  const parsed = securityGroupSyncJobSchema.safeParse(job?.data)
  if (!parsed.success) return

  // A follow-up job carries newer edits; the group stays pending until it ran.
  if (await hasFollowUpSecurityGroupSync(parsed.data.pveName, job.id)) return

  await db
    .update(securityGroupTable)
    .set({ syncedAt: new Date(), syncError: null, syncStatus: "synced" })
    .where(eq(securityGroupTable.id, parsed.data.securityGroupId))
})

securityGroupSyncWorker.on("failed", async (job, error) => {
  console.error("Security group sync job failed:", job?.id, error)

  const parsed = securityGroupSyncJobSchema.safeParse(job?.data)
  if (!job || !parsed.success) return

  const maxAttempts = job.opts.attempts ?? 1
  if (job.attemptsMade < maxAttempts) return

  // A deleted group has no row to mark; the failed job stays in the admin
  // queue view for the operator.
  const [group] = await db
    .update(securityGroupTable)
    .set({
      syncError: error instanceof Error ? error.message : "Unknown error",
      syncStatus: "failed",
    })
    .where(eq(securityGroupTable.id, parsed.data.securityGroupId))
    .returning()

  if (!group) return

  await logActivity(db, "security_group_sync_failed", {
    actorType: "system",
    channel: "worker",
    metadata: { error: error?.message ?? "Unknown error", name: group.name },
    organizationId: group.organizationId,
    referenceId: group.id,
    referenceType: "security_group",
  })
})

void securityGroupSyncWorker.run()
