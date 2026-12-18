import type { Job } from "bullmq"
import { Worker, createNodeRedisClient } from "bullmq"
import { and, eq, isNull, ne } from "drizzle-orm"

import { getProxmoxClient } from "@/lib/proxmox"
import { getRedisClient } from "@/lib/redis"
import { logActivity } from "@/modules/activity/services/activity"
import { DELETE_INSTANCE_QUEUE_KEY } from "@/modules/instances/queues/delete-instance-queue"
import { syncOrgIpset } from "@/modules/instances/services/firewall-address"
import {
  destroyInstance,
  stopInstanceIfRunning,
} from "@/modules/instances/services/instance"
import { releaseIpAddress } from "@/modules/networking/services/network"
import { db } from "@/server/db"
import {
  instanceSecurityGroupTable,
  instanceTable,
  ipAllocationTable,
} from "@/server/db/schema"

const redis = getRedisClient()
const connection = createNodeRedisClient(redis)
const proxmox = getProxmoxClient()

const deleteInstanceWorker = new Worker(
  DELETE_INSTANCE_QUEUE_KEY,
  async (job: Job): Promise<{ instanceId: string; status: string }> => {
    const { instanceId } = job.data

    const instance = await db.query.instanceTable.findFirst({
      where: (instance, { eq }) => eq(instance.id, instanceId),
      with: { ipAllocations: true },
    })

    if (!instance) return { instanceId, status: "deleted" }

    await db
      .update(instanceTable)
      .set({ status: "deleting" })
      .where(eq(instanceTable.id, instanceId))

    // A VMID is free for reuse once its VM is gone, so when a failed deletion is
    // retried the VM there may belong to a newer instance. Leave that one alone.
    const [vmidOwner] = await db
      .select({ id: instanceTable.id })
      .from(instanceTable)
      .where(
        and(
          eq(instanceTable.pveVmid, instance.pveVmid),
          ne(instanceTable.id, instanceId),
          isNull(instanceTable.deletedAt),
        ),
      )

    if (!vmidOwner) {
      await stopInstanceIfRunning(proxmox, instance.pveVmid)
      await destroyInstance(proxmox, instance.pveVmid)
    }

    // Before the addresses can be handed out again: the organization's other
    // instances would keep trusting whoever gets them next.
    await syncOrgIpset(proxmox, instance.organizationId)

    for (const ipAllocation of instance.ipAllocations) {
      await releaseIpAddress(ipAllocation.ipAddress)
      await db
        .delete(ipAllocationTable)
        .where(eq(ipAllocationTable.id, ipAllocation.id))
    }

    await db
      .delete(instanceSecurityGroupTable)
      .where(eq(instanceSecurityGroupTable.instanceId, instanceId))

    return {
      instanceId,
      status: "deleted",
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

deleteInstanceWorker.on("completed", async (job) => {
  console.info("Delete instance job completed:", job.id, job.returnvalue)

  if (!job?.data.instanceId) return

  const [instance] = await db
    .update(instanceTable)
    .set({ deletedAt: new Date(), status: "deleted" })
    .where(eq(instanceTable.id, job.data.instanceId))
    .returning()

  if (!instance) return

  await logActivity(db, "instance_deleted", {
    actorType: "system",
    channel: "worker",
    metadata: {},
    organizationId: instance.organizationId,
    referenceId: instance.id,
    referenceType: "instance",
  })
})

deleteInstanceWorker.on("failed", async (job, error) => {
  console.error("Delete instance job failed:", job?.id, error)

  if (!job?.data.instanceId) return

  const maxAttempts = job.opts.attempts ?? 1
  const isFinalAttempt = job.attemptsMade >= maxAttempts

  if (!isFinalAttempt) return

  const [instance] = await db
    .update(instanceTable)
    .set({ status: "failed" })
    .where(eq(instanceTable.id, job.data.instanceId))
    .returning()

  if (!instance) return

  await logActivity(db, "instance_deletion_failed", {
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

void deleteInstanceWorker.run()
