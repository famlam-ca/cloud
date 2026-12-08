import type { Job } from "bullmq"
import { Worker, createNodeRedisClient } from "bullmq"
import { eq } from "drizzle-orm"

import { getProxmoxClient } from "@/lib/proxmox"
import { getRedisClient } from "@/lib/redis"
import { logActivity } from "@/modules/activity/services/activity"
import {
  BACKUP_QUEUE_KEY,
  backupJobSchema,
} from "@/modules/instances/queues/backup-queue"
import {
  backupInstance,
  reconcileBackupSchedulers,
} from "@/modules/instances/services/backup"
import { db } from "@/server/db"
import { instanceTable } from "@/server/db/schema"

const redis = getRedisClient()
const connection = createNodeRedisClient(redis)
const proxmox = getProxmoxClient()

const backupWorker = new Worker(
  BACKUP_QUEUE_KEY,
  async (job: Job): Promise<{ skipped?: string; status: string }> => {
    const { instanceId } = backupJobSchema.parse(job.data)

    const instance = await db.query.instanceTable.findFirst({
      where: (i, { eq }) => eq(i.id, instanceId),
    })

    // The scheduler can fire after the toggle was turned off or the instance
    // was deleted; that is not an error.
    if (!instance || instance.deletedAt) {
      return { skipped: "instance-gone", status: "skipped" }
    }
    if (!instance.backupEnabled) {
      return { skipped: "backup-disabled", status: "skipped" }
    }
    // Transitional states (provisioning, deleting, etc.) cannot be backed up.
    if (instance.status !== "running" && instance.status !== "stopped") {
      return { skipped: `status-${instance.status}`, status: "skipped" }
    }

    await db
      .update(instanceTable)
      .set({ backupLastStatus: "running" })
      .where(eq(instanceTable.id, instance.id))

    await backupInstance(proxmox, instance.pveVmid)

    return { status: "completed" }
  },
  {
    autorun: false,
    // One vzdump at a time keeps load on the backup storage predictable.
    concurrency: 1,
    connection,
    removeOnComplete: { age: 24 * 3600, count: 1000 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
)

backupWorker.on("completed", async (job, result) => {
  console.info("Backup job completed", job.id, result)

  if (!job?.data.instanceId) return
  if (result.status !== "completed") return

  await db
    .update(instanceTable)
    .set({
      backupLastError: null,
      backupLastRunAt: new Date(),
      backupLastStatus: "completed",
    })
    .where(eq(instanceTable.id, job.data.instanceId))
})

backupWorker.on("failed", async (job, error) => {
  console.error("Backup job failed", job?.id, error)

  if (!job?.data.instanceId) return

  const [instance] = await db
    .update(instanceTable)
    .set({
      backupLastError: error?.message ?? "Unknown error",
      backupLastRunAt: new Date(),
      backupLastStatus: "failed",
    })
    .where(eq(instanceTable.id, job.data.instanceId))
    .returning()

  if (!instance) return

  await logActivity(db, "instance_backup_failed", {
    actorType: "system",
    channel: "worker",
    metadata: {
      error: error?.message ?? "Unknown error",
      instance,
    },
    organizationId: instance.organizationId,
    referenceId: instance.id,
    referenceType: "instance",
  })
})

void backupWorker.run()

reconcileBackupSchedulers()
  .then(({ added, removed }) =>
    console.info(`Backup schedulers reconciled (+${added} / -${removed})`),
  )
  .catch((error) =>
    console.error("Failed to reconcile backup schedulers", error),
  )
