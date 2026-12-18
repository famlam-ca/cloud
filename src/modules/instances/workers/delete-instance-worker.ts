import type { Job } from "bullmq"
import { Worker, createNodeRedisClient } from "bullmq"
import { and, eq, inArray, isNull, ne } from "drizzle-orm"

import { getProxmoxClient } from "@/lib/proxmox"
import { getRedisClient } from "@/lib/redis"
import { logActivity } from "@/modules/activity/services/activity"
import {
  DELETE_INSTANCE_QUEUE_KEY,
  deleteInstanceJobSchema,
} from "@/modules/instances/queues/delete-instance-queue"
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
    const { detached, instanceId } = deleteInstanceJobSchema.parse(job.data)

    const [row] = await db
      .update(instanceTable)
      .set({ status: "deleting" })
      .where(eq(instanceTable.id, instanceId))
      .returning()

    // The row is gone when the organization was deleted in the meantime.
    const instance = row ?? detached
    if (!instance) return { instanceId, status: "deleted" }

    const ipAllocations = await db
      .select({
        id: ipAllocationTable.id,
        ipAddress: ipAllocationTable.ipAddress,
      })
      .from(ipAllocationTable)
      .where(
        row
          ? eq(ipAllocationTable.instanceId, instanceId)
          : inArray(ipAllocationTable.id, detached?.ipAllocationIds ?? []),
      )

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

    for (const ipAllocation of ipAllocations) {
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

  if (!instance) {
    const { data } = deleteInstanceJobSchema.safeParse(job.data)
    if (!data?.detached) return

    // The organization is gone too, so this is platform-level.
    await logActivity(db, "instance_deletion_failed", {
      actorType: "system",
      channel: "worker",
      metadata: {
        error: error?.message ?? "Unknown error",
        instance: {
          hostname: data.detached.hostname,
          id: data.instanceId,
          organizationId: data.detached.organizationId,
        },
      },
      organizationId: null,
      referenceId: data.instanceId,
      referenceType: "instance",
    })
    return
  }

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
