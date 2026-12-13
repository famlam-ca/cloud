import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, count, eq, isNull } from "drizzle-orm"
import * as z from "zod"

import { env } from "@/env"
import { getProxmoxClient } from "@/lib/proxmox"
import { logActivity } from "@/modules/activity/services/activity"
import { getInstanceStatusFromProxmox } from "@/modules/instances/queries/instance"
import {
  addBackupNowJob,
  removeBackupScheduler,
  upsertBackupScheduler,
} from "@/modules/instances/queues/backup-queue"
import { addDeleteInstanceJob } from "@/modules/instances/queues/delete-instance-queue"
import { addFirewallSyncJob } from "@/modules/instances/queues/firewall-sync-queue"
import { instancePowerActionEnum } from "@/modules/instances/schemas/instance"
import { requestPowerAction } from "@/modules/instances/services/power-action"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  backupStatusEnum,
  firewallSyncStatusEnum,
  instanceFirewallRuleTable,
  instanceSecurityGroupTable,
  instanceStatusEnum,
  instanceTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"

const proxmox = getProxmoxClient()

const adminInstanceRowSchema = z.object({
  backupEnabled: z.boolean(),
  backupLastRunAt: z.date().nullable(),
  backupLastStatus: z.enum(backupStatusEnum.enumValues).nullable(),
  cores: z.number(),
  createdAt: z.date(),
  deletedAt: z.date().nullable(),
  disk: z.number(),
  firewallSyncStatus: z.enum(firewallSyncStatusEnum.enumValues),
  hostname: z.string(),
  id: z.string(),
  internetAccess: z.boolean(),
  ipAddress: z.string().nullable(),
  memory: z.number(),
  operatingSystem: z.object({ id: z.string(), name: z.string() }).nullable(),
  organization: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
  }),
  plan: z.object({ id: z.string(), name: z.string() }).nullable(),
  pveNode: z.string(),
  pveVmid: z.number(),
  status: z.enum(instanceStatusEnum.enumValues),
})

const adminInstanceDetailSchema = adminInstanceRowSchema.extend({
  backupLastError: z.string().nullable(),
  firewallRuleCount: z.number(),
  firewallSyncedAt: z.date().nullable(),
  firewallSyncError: z.string().nullable(),
  ipAllocations: z.array(
    z.object({
      gateway: z.string(),
      id: z.string(),
      ipAddress: z.string(),
      isPrimary: z.boolean(),
      macAddress: z.string().nullable(),
    }),
  ),
  network: z.object({ id: z.string(), name: z.string() }).nullable(),
  securityGroupCount: z.number(),
  sshKeys: z.array(
    z.object({ fingerprint: z.string(), id: z.string(), name: z.string() }),
  ),
  updatedAt: z.date(),
})

async function loadInstance(db: DB, id: string) {
  const instance = await db.query.instanceTable.findFirst({
    where: (i, { eq }) => eq(i.id, id),
    with: {
      ipAllocations: true,
      network: { columns: { id: true, name: true } },
      operatingSystem: { columns: { id: true, name: true } },
      organization: { columns: { id: true, name: true, slug: true } },
      resourcePlan: { columns: { id: true, name: true } },
      sshKeys: {
        with: {
          sshKey: { columns: { fingerprint: true, id: true, name: true } },
        },
      },
    },
  })

  if (!instance) notFound("Instance")
  return instance
}

function toRow(instance: Awaited<ReturnType<typeof loadInstance>>) {
  const primary =
    instance.ipAllocations.find((a) => a.isPrimary) ?? instance.ipAllocations[0]

  return {
    backupEnabled: instance.backupEnabled,
    backupLastRunAt: instance.backupLastRunAt,
    backupLastStatus: instance.backupLastStatus,
    cores: instance.cores,
    createdAt: instance.createdAt,
    deletedAt: instance.deletedAt,
    disk: instance.disk,
    firewallSyncStatus: instance.firewallSyncStatus,
    hostname: instance.hostname,
    id: instance.id,
    internetAccess: instance.internetAccess,
    ipAddress: primary?.ipAddress ?? null,
    memory: instance.memory,
    operatingSystem: instance.operatingSystem ?? null,
    organization: instance.organization,
    plan: instance.resourcePlan ?? null,
    pveNode: instance.pveNode,
    pveVmid: instance.pveVmid,
    status: instance.status,
  }
}

export const adminInstanceRouter = createTRPCRouter({
  backupNow: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/instance/{id}/backup-now",
          summary: "Queue an immediate backup of an instance",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await loadInstance(ctx.db, input.id)

      if (instance.deletedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Deleted instances cannot be backed up",
        })
      }
      if (!env.PROXMOX_BACKUP_STORAGE) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "PROXMOX_BACKUP_STORAGE is not configured",
        })
      }
      // The worker skips instances without backups enabled, so a one-off run
      // only makes sense for those.
      if (!instance.backupEnabled) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Enable backups on this instance first",
        })
      }

      const { jobId } = await addBackupNowJob({ instanceId: instance.id })
      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Backup job could not be created",
        })
      }

      await logActivity(ctx.db, "instance_backup_requested", {
        ...adminActor(ctx),
        metadata: { instance },
        organizationId: instance.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { jobId }
    }),

  count: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/instance/count",
          summary: "Get the total number of instances in the system",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.number())
    .query(async ({ ctx }) => {
      const [instanceCount] = await ctx.db
        .select({ count: count() })
        .from(instanceTable)
        .where(isNull(instanceTable.deletedAt))

      return instanceCount.count
    }),

  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/instance/{id}",
          summary: "Delete any instance (same grace period as members)",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [instance] = await ctx.db
        .update(instanceTable)
        .set({ deletedAt: new Date(), status: "pending_deletion" })
        .where(
          and(eq(instanceTable.id, input.id), isNull(instanceTable.deletedAt)),
        )
        .returning()

      if (!instance) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Instance not found or already deleted",
        })
      }

      await removeBackupScheduler(instance.id).catch((error) =>
        console.warn(
          `Failed to remove backup schedule for ${instance.id}`,
          error,
        ),
      )

      const { jobId } = await addDeleteInstanceJob({ instanceId: instance.id })
      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Delete instance job could not be created",
        })
      }

      await logActivity(ctx.db, "instance_deletion_requested", {
        ...adminActor(ctx),
        metadata: { instance },
        organizationId: instance.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { id: instance.id }
    }),

  get: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/instance/{id}",
          summary: "Get any instance with its relations",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(adminInstanceDetailSchema)
    .query(async ({ ctx, input }) => {
      const instance = await loadInstance(ctx.db, input.id)

      const [firewallRuleCount, securityGroupCount] = await Promise.all([
        ctx.db.$count(
          instanceFirewallRuleTable,
          eq(instanceFirewallRuleTable.instanceId, instance.id),
        ),
        ctx.db.$count(
          instanceSecurityGroupTable,
          eq(instanceSecurityGroupTable.instanceId, instance.id),
        ),
      ])

      return {
        ...toRow(instance),
        backupLastError: instance.backupLastError,
        firewallRuleCount,
        firewallSyncedAt: instance.firewallSyncedAt,
        firewallSyncError: instance.firewallSyncError,
        ipAllocations: instance.ipAllocations.map((a) => ({
          gateway: a.gateway,
          id: a.id,
          ipAddress: a.ipAddress,
          isPrimary: a.isPrimary,
          macAddress: a.macAddress,
        })),
        network: instance.network ?? null,
        securityGroupCount,
        sshKeys: instance.sshKeys.map((k) => k.sshKey),
        updatedAt: instance.updatedAt,
      }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/instance/list",
          summary: "List instances across every organization",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ includeDeleted: z.boolean().default(false) }))
    .output(z.array(adminInstanceRowSchema))
    .query(async ({ ctx, input }) => {
      const instances = await ctx.db.query.instanceTable.findMany({
        limit: 2000,
        orderBy: (i, { desc }) => desc(i.createdAt),
        where: input.includeDeleted ? undefined : (i) => isNull(i.deletedAt),
        with: {
          ipAllocations: true,
          network: { columns: { id: true, name: true } },
          operatingSystem: { columns: { id: true, name: true } },
          organization: { columns: { id: true, name: true, slug: true } },
          resourcePlan: { columns: { id: true, name: true } },
          sshKeys: {
            with: {
              sshKey: { columns: { fingerprint: true, id: true, name: true } },
            },
          },
        },
      })

      return instances.map(toRow)
    }),

  power: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/instance/{id}/power",
          summary: "Run a power action on any instance",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ action: instancePowerActionEnum, id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await loadInstance(ctx.db, input.id)

      await requestPowerAction(ctx.db, instance, input.action)

      await logActivity(ctx.db, "instance_power_action_requested", {
        ...adminActor(ctx),
        metadata: { action: input.action, instance },
        organizationId: instance.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { id: instance.id }
    }),

  refreshStatus: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/instance/{id}/refresh-status",
          summary: "Re-read an instance's power state from Proxmox",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(
      z.object({
        proxmox: z.enum(["running", "stopped", "unknown"]),
        status: z.enum(instanceStatusEnum.enumValues),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const instance = await loadInstance(ctx.db, input.id)
      const proxmoxStatus = await getInstanceStatusFromProxmox(proxmox, {
        pveVmid: instance.pveVmid,
      })

      // Only settle stable states: a transition in flight is the worker's to
      // finish, and "unknown" means the VM is gone, which we do not guess at.
      const settleable =
        !instance.deletedAt &&
        (instance.status === "running" ||
          instance.status === "stopped" ||
          instance.status === "failed")

      if (
        proxmoxStatus !== "unknown" &&
        settleable &&
        proxmoxStatus !== instance.status
      ) {
        await ctx.db
          .update(instanceTable)
          .set({ status: proxmoxStatus })
          .where(eq(instanceTable.id, instance.id))
        return { proxmox: proxmoxStatus, status: proxmoxStatus }
      }

      return { proxmox: proxmoxStatus, status: instance.status }
    }),

  retryFirewallSync: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/instance/{id}/firewall-sync",
          summary: "Queue a firewall sync for an instance",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await loadInstance(ctx.db, input.id)

      await ctx.db
        .update(instanceTable)
        .set({ firewallSyncStatus: "pending" })
        .where(eq(instanceTable.id, instance.id))

      const { jobId } = await addFirewallSyncJob({ instanceId: instance.id })
      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Firewall sync job could not be created",
        })
      }

      await logActivity(ctx.db, "firewall_sync_retry_requested", {
        ...adminActor(ctx),
        metadata: {},
        organizationId: instance.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { jobId }
    }),

  setBackupEnabled: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/instance/{id}/toggle-backup",
          summary: "Turn scheduled backups on or off for any instance",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ enabled: z.boolean(), id: z.string() }))
    .output(z.object({ backupEnabled: z.boolean(), id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Admins bypass the "allow enabling backups" setting on purpose; the
      // storage still has to exist.
      if (input.enabled && !env.PROXMOX_BACKUP_STORAGE) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "PROXMOX_BACKUP_STORAGE is not configured",
        })
      }

      const instance = await loadInstance(ctx.db, input.id)
      if (instance.deletedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Backups cannot be changed on a deleted instance",
        })
      }
      if (instance.backupEnabled === input.enabled) {
        return { backupEnabled: instance.backupEnabled, id: instance.id }
      }

      await ctx.db
        .update(instanceTable)
        .set({ backupEnabled: input.enabled })
        .where(eq(instanceTable.id, instance.id))

      try {
        if (input.enabled) {
          await upsertBackupScheduler({ instanceId: instance.id })
        } else {
          await removeBackupScheduler(instance.id)
        }
      } catch (error) {
        await ctx.db
          .update(instanceTable)
          .set({ backupEnabled: instance.backupEnabled })
          .where(eq(instanceTable.id, instance.id))
        throw error
      }

      await logActivity(ctx.db, "instance_backup_updated", {
        ...adminActor(ctx),
        metadata: { enabled: input.enabled, instance },
        organizationId: instance.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { backupEnabled: input.enabled, id: instance.id }
    }),
})
