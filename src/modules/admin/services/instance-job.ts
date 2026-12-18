import { TRPCError } from "@trpc/server"
import type { Job } from "bullmq"
import type { SQL } from "drizzle-orm"
import { and, eq, inArray, isNotNull, isNull, max, ne } from "drizzle-orm"
import * as z from "zod"

import { QUEUES } from "@/modules/admin/queues/registry"
import {
  POWER_ACTION_SOURCE_STATUSES,
  POWER_ACTION_TRANSIENT_STATUS,
} from "@/modules/instances/helpers/status"
import { instancePowerActionEnum } from "@/modules/instances/schemas/instance"
import { activityTable, instanceTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

import type {
  InstanceJobAction,
  InstanceJobQueue,
  InstanceJobState,
  QueuedInstanceJob,
} from "../helpers/instance-job"
import {
  INSTANCE_JOB_QUEUES,
  INSTANCE_JOB_STATES,
  isScheduledBackup,
  pickInstanceJobs,
} from "../helpers/instance-job"

const jobDataSchema = z.object({
  action: instancePowerActionEnum.optional().catch(undefined),
  instanceId: z.string(),
})

async function loadQueue(
  queue: InstanceJobQueue,
): Promise<QueuedInstanceJob[]> {
  const bull = QUEUES[queue].get()
  const [queuePaused, ...lists] = await Promise.all([
    bull.isPaused(),
    // Ascending, so waiting jobs come in the order they will run.
    ...INSTANCE_JOB_STATES.map((state) => bull.getJobs([state], 0, -1, true)),
  ])
  const byState = Object.fromEntries(
    INSTANCE_JOB_STATES.map((state, index) => [
      state,
      // A job removed while the list loads comes back empty.
      (lists[index] ?? []).filter(Boolean),
    ]),
  ) as Record<InstanceJobState, Job[]>

  // By id: a job that changes state while the lists load is in two of them.
  const jobs = new Map<string, QueuedInstanceJob>()
  for (const state of ["failed", "delayed", "waiting", "active"] as const) {
    for (const [index, job] of byState[state].entries()) {
      const { data } = jobDataSchema.safeParse(job.data)
      if (!data || !job.id) continue

      jobs.set(job.id, {
        ahead: state === "waiting" ? index + byState.active.length : 0,
        attemptsMade: job.attemptsMade,
        delayMs: job.delay ?? 0,
        failedAt:
          state === "failed" && job.finishedOn
            ? new Date(job.finishedOn)
            : null,
        failedReason: job.failedReason || null,
        instanceId: data.instanceId,
        isFirst: state === "waiting" && index === 0,
        jobId: job.id,
        powerAction: data.action ?? null,
        queue,
        queuedAt: new Date(job.timestamp),
        queuePaused,
        state,
      })
    }
  }

  return [...jobs.values()]
}

/** The jobs an admin can see and act on from an instance, for one or for all. */
export async function listInstanceJobs(db: DB, instanceId?: string) {
  const queued = (await Promise.all(INSTANCE_JOB_QUEUES.map(loadQueue)))
    .flat()
    .filter(
      (job) =>
        !isScheduledBackup(job) &&
        (instanceId === undefined || job.instanceId === instanceId),
    )
  if (queued.length === 0) return []

  const ids = [...new Set(queued.map((job) => job.instanceId))]
  const [instances, powerRequests] = await Promise.all([
    db
      .select({
        backupEnabled: instanceTable.backupEnabled,
        backupLastStatus: instanceTable.backupLastStatus,
        deletedAt: instanceTable.deletedAt,
        firewallSyncStatus: instanceTable.firewallSyncStatus,
        id: instanceTable.id,
        status: instanceTable.status,
      })
      .from(instanceTable)
      .where(inArray(instanceTable.id, ids)),
    db
      .select({
        instanceId: activityTable.referenceId,
        lastAt: max(activityTable.timestamp),
      })
      .from(activityTable)
      .where(
        and(
          eq(activityTable.type, "instance_power_action_requested"),
          inArray(activityTable.referenceId, ids),
        ),
      )
      .groupBy(activityTable.referenceId),
  ])

  return instances.flatMap((instance) =>
    pickInstanceJobs(
      instance,
      queued.filter((job) => job.instanceId === instance.id),
      powerRequests.find((r) => r.instanceId === instance.id)?.lastAt ?? null,
    ),
  )
}

type InstanceJob = Awaited<ReturnType<typeof listInstanceJobs>>[number]
type InstancePatch = Partial<
  Pick<typeof instanceTable.$inferSelect, "firewallSyncStatus" | "status">
>

/**
 * What the instance changes to when its job is put back to work, and what it
 * must look like for that to be allowed. The same as when the job was first
 * requested, so nothing else can be started on the instance meanwhile.
 */
function getClaim(job: InstanceJob): { patch: InstancePatch; where?: SQL } {
  if (job.action === "run-next") return { patch: {} }

  switch (job.queue) {
    case "backup":
      return { patch: {} }
    case "delete-instance":
      return {
        patch: { status: "deleting" },
        where: and(
          isNotNull(instanceTable.deletedAt),
          ne(instanceTable.status, "deleted"),
        ),
      }
    case "firewall-sync":
      return {
        patch: { firewallSyncStatus: "pending" },
        where: isNull(instanceTable.deletedAt),
      }
    case "power-action":
      if (!job.powerAction || job.action !== "retry") return { patch: {} }
      return {
        patch: { status: POWER_ACTION_TRANSIENT_STATUS[job.powerAction] },
        where: and(
          isNull(instanceTable.deletedAt),
          inArray(
            instanceTable.status,
            POWER_ACTION_SOURCE_STATUSES[job.powerAction],
          ),
        ),
      }
    case "provision":
      if (job.action !== "retry") return { patch: {} }
      return {
        patch: { status: "queued" },
        where: and(
          isNull(instanceTable.deletedAt),
          eq(instanceTable.status, "failed"),
        ),
      }
    default:
      return job.queue satisfies never
  }
}

function movedOn(): never {
  throw new TRPCError({
    code: "CONFLICT",
    message: "This job has changed since the page loaded. Check it again.",
  })
}

async function runAction(job: Job, action: InstanceJobAction) {
  switch (action) {
    case "promote":
      await job.promote()
      break
    case "retry":
      // A fresh set of attempts, like the first time it was queued.
      await job.retry("failed", { resetAttemptsMade: true })
      break
    case "run-next":
      await job.changePriority({ lifo: true, priority: 0 })
      break
    default:
      action satisfies never
  }
}

/**
 * Retries, promotes or moves up one of the instance's jobs. Only what
 * `listInstanceJobs` offers right now is allowed, so a stale page cannot run a
 * job the instance has moved past. Callers log the activity.
 */
export async function runInstanceJob(
  db: DB,
  instance: { id: string } & Required<InstancePatch>,
  input: { action: InstanceJobAction; jobId: string; queue: InstanceJobQueue },
) {
  const job = (await listInstanceJobs(db, instance.id)).find(
    (j) => j.jobId === input.jobId && j.queue === input.queue,
  )
  if (!job || job.action !== input.action) movedOn()

  const bullJob = await QUEUES[job.queue].get().getJob(job.jobId)
  if (!bullJob) movedOn()

  // Before the job runs: the worker sets its own statuses from then on.
  const { patch, where } = getClaim(job)
  const changesInstance = Object.keys(patch).length > 0
  if (changesInstance) {
    const claimed = await db
      .update(instanceTable)
      .set(patch)
      .where(and(eq(instanceTable.id, instance.id), where))
      .returning({ id: instanceTable.id })
    if (claimed.length === 0) movedOn()
  }

  try {
    await runAction(bullJob, input.action)
  } catch (error) {
    if (changesInstance) {
      await db
        .update(instanceTable)
        .set({
          firewallSyncStatus: instance.firewallSyncStatus,
          status: instance.status,
        })
        .where(eq(instanceTable.id, instance.id))
    }
    throw error
  }
}
