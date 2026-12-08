import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import type { Job } from "bullmq"
import { inArray, ne, sql } from "drizzle-orm"
import * as z from "zod"

import { env } from "@/env"
import { opnsenseClient } from "@/lib/opnsense"
import { getProxmoxClient } from "@/lib/proxmox"
import { getRedisClient } from "@/lib/redis"
import { addCleanupActivityNowJob } from "@/modules/activity/queues/cleanup-activity-queue"
import { logActivity } from "@/modules/activity/services/activity"
import type { QueueSlug } from "@/modules/admin/queues/registry"
import {
  QUEUES,
  QUEUE_JOB_STATES,
  QUEUE_SLUGS,
} from "@/modules/admin/queues/registry"
import { getBackupQueue } from "@/modules/instances/queues/backup-queue"
import { reconcileBackupSchedulers } from "@/modules/instances/services/backup"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import { instanceStatusEnum, instanceTable } from "@/server/db/schema"

import { adminActor, notFound, probe } from "../../helpers"

const proxmox = getProxmoxClient()

const queueSlugSchema = z.enum(QUEUE_SLUGS)
const healthSchema = z.object({
  detail: z.string().nullable(),
  latencyMs: z.number(),
  ok: z.boolean(),
})

const jobSchema = z.object({
  attemptsMade: z.number(),
  data: z.unknown(),
  delay: z.number(),
  failedReason: z.string().nullable(),
  finishedOn: z.date().nullable(),
  id: z.string(),
  name: z.string(),
  processedOn: z.date().nullable(),
  returnValue: z.unknown(),
  timestamp: z.date(),
})

function toJob(job: Job) {
  return {
    attemptsMade: job.attemptsMade,
    data: job.data ?? null,
    delay: job.delay ?? 0,
    failedReason: job.failedReason ?? null,
    finishedOn: job.finishedOn ? new Date(job.finishedOn) : null,
    id: String(job.id),
    name: job.name,
    processedOn: job.processedOn ? new Date(job.processedOn) : null,
    returnValue: job.returnvalue ?? null,
    timestamp: new Date(job.timestamp),
  }
}

async function getJobOrThrow(queue: QueueSlug, jobId: string) {
  const job = await QUEUES[queue].get().getJob(jobId)
  if (!job) notFound("Job")
  return job
}

function num(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

export const adminInfraRouter = createTRPCRouter({
  drift: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/drift",
          summary: "Compare instances in the database with VMs in Proxmox",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        missingVms: z.array(
          z.object({
            hostname: z.string(),
            id: z.string(),
            pveVmid: z.number(),
            status: z.enum(instanceStatusEnum.enumValues),
          }),
        ),
        orphanVms: z.array(
          z.object({
            name: z.string().nullable(),
            status: z.string().nullable(),
            vmid: z.number(),
          }),
        ),
        pool: z.string(),
        statusMismatches: z.array(
          z.object({
            database: z.enum(instanceStatusEnum.enumValues),
            hostname: z.string(),
            id: z.string(),
            proxmox: z.string(),
            pveVmid: z.number(),
          }),
        ),
      }),
    )
    .query(async ({ ctx }) => {
      const [resources, tracked] = await Promise.all([
        proxmox.cluster.resources.$get({ type: "vm" }),
        // Anything not fully deleted should still have a VM (or be about to).
        ctx.db
          .select({
            hostname: instanceTable.hostname,
            id: instanceTable.id,
            pveVmid: instanceTable.pveVmid,
            status: instanceTable.status,
          })
          .from(instanceTable)
          .where(ne(instanceTable.status, "deleted")),
      ])

      const vms = resources.filter(
        (vm) => typeof vm.vmid === "number" && !vm.template,
      )
      const vmById = new Map(vms.map((vm) => [vm.vmid as number, vm]))
      const trackedVmids = new Set(tracked.map((i) => i.pveVmid))

      const orphanVms = vms
        .filter(
          (vm) =>
            vm.pool === env.PROXMOX_POOL &&
            !trackedVmids.has(vm.vmid as number),
        )
        .map((vm) => ({
          name: vm.name ?? null,
          status: vm.status ?? null,
          vmid: vm.vmid as number,
        }))

      // Not cloned yet is not missing.
      const missingVms = tracked.filter(
        (i) =>
          !vmById.has(i.pveVmid) &&
          i.status !== "queued" &&
          i.status !== "provisioning",
      )

      const statusMismatches = tracked.flatMap((i) => {
        const vm = vmById.get(i.pveVmid)
        if (!vm || (i.status !== "running" && i.status !== "stopped")) return []
        const actual = vm.status === "running" ? "running" : "stopped"
        return actual === i.status
          ? []
          : [
              {
                database: i.status,
                hostname: i.hostname,
                id: i.id,
                proxmox: vm.status ?? "unknown",
                pveVmid: i.pveVmid,
              },
            ]
      })

      return {
        missingVms,
        orphanVms,
        pool: env.PROXMOX_POOL,
        statusMismatches,
      }
    }),

  environment: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/environment",
          summary: "Non-secret configuration the platform is running with",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          group: z.string(),
          key: z.string(),
          value: z.string().nullable(),
        }),
      ),
    )
    .query(() => {
      // Secrets (tokens, keys, passwords, DATABASE_URL) are deliberately absent.
      const range = (r: [number, number]) => `${r[0]} - ${r[1]}`

      return [
        {
          group: "Platform",
          key: "NEXT_PUBLIC_URL",
          value: env.NEXT_PUBLIC_URL,
        },
        { group: "Platform", key: "NODE_ENV", value: env.NODE_ENV },
        {
          group: "Platform",
          key: "NEXT_PUBLIC_API_VERSION",
          value: env.NEXT_PUBLIC_API_VERSION,
        },
        { group: "Proxmox", key: "PROXMOX_HOST", value: env.PROXMOX_HOST },
        { group: "Proxmox", key: "PROXMOX_NODE", value: env.PROXMOX_NODE },
        { group: "Proxmox", key: "PROXMOX_POOL", value: env.PROXMOX_POOL },
        {
          group: "Proxmox",
          key: "PROXMOX_TOKEN_ID",
          value: env.PROXMOX_TOKEN_ID,
        },
        {
          group: "Proxmox",
          key: "PROXMOX_BACKUP_STORAGE",
          value: env.PROXMOX_BACKUP_STORAGE ?? null,
        },
        {
          group: "Proxmox",
          key: "NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE",
          value: range(env.NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE),
        },
        {
          group: "Proxmox",
          key: "NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE",
          value: range(env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE),
        },
        {
          group: "Network",
          key: "OPNSENSE_API_ENDPOINT",
          value: env.OPNSENSE_API_ENDPOINT,
        },
        {
          group: "Network",
          key: "OPNSENSE_CLOUD_NETWORK_VLAN_ID",
          value: env.OPNSENSE_CLOUD_NETWORK_VLAN_ID,
        },
        {
          group: "Network",
          key: "OPNSENSE_SUBNET_UUID",
          value: env.OPNSENSE_SUBNET_UUID,
        },
        {
          group: "Network",
          key: "CLOUD_NETWORK_CIDR",
          value: env.CLOUD_NETWORK_CIDR,
        },
        {
          group: "Network",
          key: "PLATFORM_ADMIN_CIDR",
          value: env.PLATFORM_ADMIN_CIDR,
        },
        {
          group: "Network",
          key: "TRUSTED_PROXIES",
          value: env.TRUSTED_PROXIES ?? null,
        },
        {
          group: "Auth",
          key: "NEXT_PUBLIC_OAUTH_PROVIDER_ID",
          value: env.NEXT_PUBLIC_OAUTH_PROVIDER_ID,
        },
        {
          group: "Auth",
          key: "OAUTH_DISCOVERY_URL",
          value: env.OAUTH_DISCOVERY_URL,
        },
      ]
    }),

  health: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/health",
          summary: "Reachability of every service the platform depends on",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        database: healthSchema,
        opnsense: healthSchema,
        proxmox: healthSchema,
        redis: healthSchema,
      }),
    )
    .query(async ({ ctx }) => {
      const [database, redis, proxmoxHealth, opnsense] = await Promise.all([
        probe(async () => {
          await ctx.db.execute(sql`select 1`)
          return "PostgreSQL"
        }),
        probe(async () => await getRedisClient().ping()),
        probe(async () => {
          const version = await proxmox.version.$get()
          return `PVE ${version.version}`
        }),
        probe(async () => {
          const { data } = await opnsenseClient.get("/kea/service/status")
          return `Kea ${data?.status ?? "unknown"}`
        }),
      ])

      return { database, opnsense, proxmox: proxmoxHealth, redis }
    }),

  jobs: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/queue/{queue}/jobs",
          summary: "List jobs in one state of a queue",
          tags: ["Admin"],
        }),
      ),
    )
    .input(
      z.object({
        limit: z.int().min(1).max(200).default(50),
        queue: queueSlugSchema,
        state: z.enum(QUEUE_JOB_STATES),
      }),
    )
    .output(z.array(jobSchema))
    .query(async ({ input }) => {
      const jobs = await QUEUES[input.queue]
        .get()
        .getJobs([input.state], 0, input.limit - 1)

      return jobs.filter(Boolean).map(toJob)
    }),

  node: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/node",
          summary: "Proxmox node status and storage",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        cpu: z.number(),
        cpuModel: z.string().nullable(),
        cpus: z.number(),
        kernel: z.string().nullable(),
        loadAverage: z.array(z.string()),
        memory: z.object({ total: z.number(), used: z.number() }),
        name: z.string(),
        pveVersion: z.string().nullable(),
        rootfs: z.object({ total: z.number(), used: z.number() }),
        storage: z.array(
          z.object({
            active: z.boolean(),
            content: z.string().nullable(),
            isBackupTarget: z.boolean(),
            name: z.string(),
            shared: z.boolean(),
            total: z.number(),
            type: z.string(),
            used: z.number(),
          }),
        ),
        uptime: z.number(),
        vms: z.object({
          pool: z.number(),
          running: z.number(),
          total: z.number(),
        }),
      }),
    )
    .query(async () => {
      const node = proxmox.nodes.$(env.PROXMOX_NODE)
      const [status, storage, resources] = await Promise.all([
        node.status.$get(),
        node.storage.$get(),
        proxmox.cluster.resources.$get({ type: "vm" }),
      ])

      const vms = resources.filter((vm) => !vm.template)

      return {
        cpu: num(status.cpu),
        cpuModel: status.cpuinfo?.model ?? null,
        cpus: num(status.cpuinfo?.cpus),
        kernel: status.kversion ?? null,
        loadAverage: (status.loadavg ?? []).map(String),
        memory: {
          total: num(status.memory?.total),
          used: num(status.memory?.used),
        },
        name: env.PROXMOX_NODE,
        pveVersion: status.pveversion ?? null,
        rootfs: {
          total: num(status.rootfs?.total),
          used: num(status.rootfs?.used),
        },
        storage: storage
          .map((s) => ({
            active: !!s.active,
            content: s.content ?? null,
            isBackupTarget: s.storage === env.PROXMOX_BACKUP_STORAGE,
            name: s.storage,
            shared: !!s.shared,
            total: num(s.total),
            type: s.type,
            used: num(s.used),
          }))
          .toSorted((a, b) => a.name.localeCompare(b.name)),
        uptime: num(status.uptime),
        vms: {
          pool: vms.filter((vm) => vm.pool === env.PROXMOX_POOL).length,
          running: vms.filter((vm) => vm.status === "running").length,
          total: vms.length,
        },
      }
    }),

  pauseQueue: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/infra/queue/{queue}/pause",
          summary: "Pause or resume a queue",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ paused: z.boolean(), queue: queueSlugSchema }))
    .output(z.object({ paused: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const queue = QUEUES[input.queue].get()
      if (input.paused) await queue.pause()
      else await queue.resume()

      await logActivity(
        ctx.db,
        input.paused ? "queue_paused" : "queue_resumed",
        {
          ...adminActor(ctx),
          metadata: { queue: QUEUES[input.queue].label },
          referenceId: input.queue,
          referenceType: "platform",
        },
      )

      return { paused: input.paused }
    }),

  promoteJob: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/infra/queue/{queue}/jobs/{jobId}/promote",
          summary: "Run a delayed job now",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ jobId: z.string(), queue: queueSlugSchema }))
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobOrThrow(input.queue, input.jobId)
      if (!(await job.isDelayed())) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only delayed jobs can be run early",
        })
      }
      await job.promote()

      await logActivity(ctx.db, "queue_job_promoted", {
        ...adminActor(ctx),
        metadata: { jobId: input.jobId, queue: QUEUES[input.queue].label },
        referenceId: input.jobId,
        referenceType: "platform",
      })

      return { jobId: input.jobId }
    }),

  queues: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/queues",
          summary: "Job counts for every BullMQ queue",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          counts: z.record(z.enum(QUEUE_JOB_STATES), z.number()),
          description: z.string(),
          label: z.string(),
          name: z.string(),
          paused: z.boolean(),
          slug: queueSlugSchema,
        }),
      ),
    )
    .query(async () => {
      return await Promise.all(
        QUEUE_SLUGS.map(async (slug) => {
          const config = QUEUES[slug]
          const queue = config.get()
          const [counts, paused] = await Promise.all([
            queue.getJobCounts(...QUEUE_JOB_STATES),
            queue.isPaused(),
          ])

          return {
            counts: Object.fromEntries(
              QUEUE_JOB_STATES.map((state) => [state, counts[state] ?? 0]),
            ) as Record<(typeof QUEUE_JOB_STATES)[number], number>,
            description: config.description,
            label: config.label,
            name: config.name,
            paused,
            slug,
          }
        }),
      )
    }),

  reconcileBackups: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/infra/schedulers/reconcile-backups",
          summary: "Make backup schedules match the database",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.object({ added: z.number(), removed: z.number() }))
    .mutation(async ({ ctx }) => {
      const result = await reconcileBackupSchedulers()

      await logActivity(ctx.db, "backup_schedulers_reconciled", {
        ...adminActor(ctx),
        metadata: result,
        referenceId: "backup",
        referenceType: "platform",
      })

      return result
    }),

  removeJob: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/infra/queue/{queue}/jobs/{jobId}",
          summary: "Remove a job from a queue",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ jobId: z.string(), queue: queueSlugSchema }))
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobOrThrow(input.queue, input.jobId)
      if (await job.isActive()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A running job can not be removed",
        })
      }
      await job.remove()

      await logActivity(ctx.db, "queue_job_removed", {
        ...adminActor(ctx),
        metadata: { jobId: input.jobId, queue: QUEUES[input.queue].label },
        referenceId: input.jobId,
        referenceType: "platform",
      })

      return { jobId: input.jobId }
    }),

  retryJob: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/infra/queue/{queue}/jobs/{jobId}/retry",
          summary: "Retry a failed job",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ jobId: z.string(), queue: queueSlugSchema }))
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobOrThrow(input.queue, input.jobId)
      if (!(await job.isFailed())) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only failed jobs can be retried",
        })
      }
      await job.retry("failed")

      await logActivity(ctx.db, "queue_job_retried", {
        ...adminActor(ctx),
        metadata: { jobId: input.jobId, queue: QUEUES[input.queue].label },
        referenceId: input.jobId,
        referenceType: "platform",
      })

      return { jobId: input.jobId }
    }),

  runCleanupNow: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/infra/schedulers/cleanup-activity",
          summary: "Run the activity cleanup now",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.object({ jobId: z.string().nullable() }))
    .mutation(async () => {
      // The worker logs activity_cleanup_completed itself.
      const { jobId } = await addCleanupActivityNowJob()
      return { jobId: jobId ?? null }
    }),

  schedulers: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/infra/schedulers",
          summary: "Repeating jobs (backup schedules, nightly cleanup)",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          id: z.string(),
          instance: z
            .object({ hostname: z.string(), id: z.string() })
            .nullable(),
          next: z.date().nullable(),
          pattern: z.string().nullable(),
          queue: queueSlugSchema,
          tz: z.string().nullable(),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const [backup, cleanup] = await Promise.all([
        getBackupQueue().getJobSchedulers(),
        QUEUES["cleanup-activity"].get().getJobSchedulers(),
      ])

      const instanceIds = backup
        .map((s) => (s.id ?? s.key).replace(/^backup:/, ""))
        .filter((id) => z.uuid().safeParse(id).success)

      const instances = instanceIds.length
        ? await ctx.db
            .select({ hostname: instanceTable.hostname, id: instanceTable.id })
            .from(instanceTable)
            .where(inArray(instanceTable.id, instanceIds))
        : []

      return [
        ...cleanup.map((s) => ({
          id: s.id ?? s.key,
          instance: null,
          next: s.next ? new Date(s.next) : null,
          pattern: s.pattern ?? null,
          queue: "cleanup-activity" as const,
          tz: s.tz ?? null,
        })),
        ...backup.map((s) => {
          const id = s.id ?? s.key
          return {
            id,
            instance: instances.find((i) => `backup:${i.id}` === id) ?? null,
            next: s.next ? new Date(s.next) : null,
            pattern: s.pattern ?? null,
            queue: "backup" as const,
            tz: s.tz ?? null,
          }
        }),
      ]
    }),
})
