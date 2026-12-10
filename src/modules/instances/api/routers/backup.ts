import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import * as z from "zod"

import { env } from "@/env"
import { getProxmoxClient } from "@/lib/proxmox"
import { logActivity } from "@/modules/activity/services/activity"
import { getOrgInstanceOrThrow } from "@/modules/instances/queries/instance"
import {
  addBackupNowJob,
  getNextScheduledBackupAt,
  getPendingBackupState,
} from "@/modules/instances/queues/backup-queue"
import {
  instanceBackupOverviewSchema,
  instanceBackupSchema,
} from "@/modules/instances/schemas/backup"
import {
  deleteBackupArchive,
  listInstanceBackups,
} from "@/modules/instances/services/backup"
import { getPlatformSetting } from "@/modules/platform-settings/services/platform-setting"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"

const proxmox = getProxmoxClient()

const instanceInput = z.object({ instanceId: z.string() })

/** Fails with a readable message when Proxmox can not be reached. */
async function fromProxmox<T>(promise: Promise<T>, action: string) {
  try {
    return await promise
  } catch (error) {
    console.error(`Failed to ${action}`, error)
    throw new TRPCError({
      cause: error,
      code: "INTERNAL_SERVER_ERROR",
      message: `Could not ${action}. Please try again later.`,
    })
  }
}

export const instanceBackupRouter = createTRPCRouter({
  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{instanceId}/backups",
          successStatus: 202,
          summary: "Queue an immediate backup of an instance",
          tags: ["Backups"],
        }),
      ),
    )
    .input(instanceInput)
    .output(z.object({ jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.instanceId,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:backup",
      )

      if (instance.deletedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Deleted instances cannot be backed up",
        })
      }
      if (!env.PROXMOX_BACKUP_STORAGE) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Backups are not configured on this platform. Please contact support.",
        })
      }
      // The worker skips instances without backups enabled, so a one-off run
      // only makes sense for those.
      if (!instance.backupEnabled) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Turn on backups for this instance first",
        })
      }
      if (instance.status !== "running" && instance.status !== "stopped") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Backups can only run while the instance is running or stopped",
        })
      }
      // One at a time per instance, so repeated clicks do not fill the queue
      // (and the storage) with back-to-back runs.
      if (await getPendingBackupState(instance.id)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "A backup of this instance is already queued or running",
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
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { instance },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { jobId }
    }),

  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/instance/{instanceId}/backups",
          summary: "Delete one backup of an instance",
          tags: ["Backups"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string(), volid: z.string().min(1) }))
    .output(z.object({ volid: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.instanceId,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:backup",
      )

      // Only archives listed for this instance can be deleted, so a caller can
      // never name another instance's (or another org's) volume.
      const backups = await fromProxmox(
        listInstanceBackups(proxmox, instance.pveVmid, instance.createdAt),
        "load backups",
      )
      const backup = backups.find((b) => b.volid === input.volid)

      if (!backup) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Backup not found",
        })
      }
      if (backup.protected) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "This backup is protected and cannot be deleted. Please contact support.",
        })
      }

      await fromProxmox(
        deleteBackupArchive(proxmox, backup.volid),
        "delete the backup",
      )

      await logActivity(ctx.db, "instance_backup_deleted", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { instance, volid: backup.volid },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { volid: backup.volid }
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/instance/{instanceId}/backups",
          summary: "List the backups of an instance, newest first",
          tags: ["Backups"],
        }),
      ),
    )
    .input(instanceInput)
    .output(z.object({ items: z.array(instanceBackupSchema) }))
    .query(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.instanceId,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:backup",
      )

      const items = await fromProxmox(
        listInstanceBackups(proxmox, instance.pveVmid, instance.createdAt),
        "load backups",
      )

      return { items }
    }),

  overview: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/instance/{instanceId}/backups/overview",
          summary:
            "Backup schedule, retention and current state of an instance",
          tags: ["Backups"],
        }),
      ),
    )
    .input(instanceInput)
    .output(instanceBackupOverviewSchema)
    .query(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.instanceId,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:backup",
      )

      const [canEnable, keepLast, nextRunAt, pending] = await Promise.all([
        getPlatformSetting("backups.memberToggleEnabled"),
        getPlatformSetting("backups.keepLast"),
        instance.backupEnabled
          ? getNextScheduledBackupAt(instance.id)
          : Promise.resolve(null),
        getPendingBackupState(instance.id),
      ])

      return {
        canEnable,
        configured: !!env.PROXMOX_BACKUP_STORAGE,
        enabled: instance.backupEnabled,
        keepLast,
        lastError: instance.backupLastError,
        lastRunAt: instance.backupLastRunAt,
        lastStatus: instance.backupLastStatus,
        nextRunAt,
        pending,
      }
    }),
})
