import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import type { inferProcedureBuilderResolverOptions } from "@trpc/server"
import { TRPCError } from "@trpc/server"
import { and, eq, isNull, lt, or, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { env } from "@/env"
import { getProxmoxClient } from "@/lib/proxmox"
import { logActivity } from "@/modules/activity/services/activity"
import { generateMacAddress } from "@/modules/instances/helpers/mac-address"
import {
  getNextVmid,
  getOrgInstanceOrThrow,
} from "@/modules/instances/queries/instance"
import {
  removeBackupScheduler,
  upsertBackupScheduler,
} from "@/modules/instances/queues/backup-queue"
import { addDeleteInstanceJob } from "@/modules/instances/queues/delete-instance-queue"
import { addFirewallSyncJob } from "@/modules/instances/queues/firewall-sync-queue"
import { addProvisionJob } from "@/modules/instances/queues/provision-queue"
import type { InstancePowerActionEnum } from "@/modules/instances/schemas/instance"
import {
  instanceListItemSchema,
  refinedCreateInstanceSchema,
  refinedUpdateInstanceSchema,
  selectInstanceSchema,
} from "@/modules/instances/schemas/instance"
import { sshStatusSchema } from "@/modules/instances/schemas/ssh-status"
import { requestPowerAction } from "@/modules/instances/services/power-action"
import { getSshStatus } from "@/modules/instances/services/ssh-status"
import { getCloudNetwork } from "@/modules/networking/queries/network"
import { createDhcpReservation } from "@/modules/networking/services/network"
import { getPlatformSetting } from "@/modules/platform-settings/services/platform-setting"
import { selectSSHKeySchema } from "@/modules/ssh-keys/schemas/ssh-key"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import {
  accessBindingTable,
  firewallSyncStatusEnum,
  instanceSSHKeyTable,
  instanceTable,
  ipAllocationTable,
  member as organizationMemberTable,
  sshKeyTable,
} from "@/server/db/schema"
import { isUniqueConstraintError } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"
import { loadAccessInput } from "@/server/permissions/load"
import {
  can,
  effectivePermissions,
  instanceFilter,
} from "@/server/permissions/resolve"

const PROXMOX_DEFAULT_NODE = env.PROXMOX_NODE

const proxmox = getProxmoxClient()

export const instanceRouter = createTRPCRouter({
  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/create",
          successStatus: 202,
          summary: "Create a new instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(refinedCreateInstanceSchema)
    .output(
      z.object({
        instanceId: z.uuid(),
        jobId: z.string(),
        message: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.session.userId

      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "instance:create",
        userId,
      })

      if (!(await getPlatformSetting("instances.creationEnabled"))) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Creating instances is temporarily disabled.",
        })
      }

      const maxInstances = await getPlatformSetting(
        "instances.maxPerOrganization",
      )
      if (maxInstances > 0) {
        const liveCount = await ctx.db.$count(
          instanceTable,
          and(
            eq(instanceTable.organizationId, ctx.organizationId),
            isNull(instanceTable.deletedAt),
          ),
        )
        if (liveCount >= maxInstances) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `This organization has reached its limit of ${maxInstances} instances.`,
          })
        }
      }

      // The key is attached to the new instance, so the user must be allowed
      // to see the organization's SSH keys.
      if (!can(access, "sshKey:read")) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Missing permission: sshKey:read",
        })
      }

      const macAddress = generateMacAddress()

      const plan = await ctx.db.query.resourcePlanTable.findFirst({
        where: (plan, { eq, or }) =>
          or(
            eq(plan.id, input.resourcePlanId),
            eq(plan.slug, input.resourcePlanId),
          ),
      })

      if (!plan) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Resource plan ${input.resourcePlanId} not found`,
        })
      }

      // Admins retire plans and templates by marking them inactive or
      // deprecated; the form hides them, and the API must agree.
      if (plan.status !== "active") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Resource plan ${plan.name} is not available`,
        })
      }

      const operatingSystem = await ctx.db.query.operatingSystemTable.findFirst(
        {
          where: (os, { eq, or }) =>
            or(
              eq(os.id, input.operatingSystemId),
              eq(os.slug, input.operatingSystemId),
            ),
        },
      )

      if (!operatingSystem || operatingSystem.status !== "active") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Operating system ${input.operatingSystemId} is not available`,
        })
      }

      const [sshKey] = await ctx.db
        .select()
        .from(sshKeyTable)
        .where(
          and(
            eq(sshKeyTable.id, input.sshKeyId),
            eq(sshKeyTable.organizationId, ctx.organizationId),
          ),
        )

      if (!sshKey) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `SSH key ${input.sshKeyId} not found`,
        })
      }

      const { instance, network } = await ctx.db.transaction(async (tx) => {
        // One create at a time: the next VMID and IP address are only taken
        // once this transaction commits, so two at once would pick the same.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext('instance_create'))`,
        )

        const network = await getCloudNetwork(tx)
        const nextVmid = await getNextVmid(proxmox, tx)
        const instanceHostname = input.hostname.toLowerCase()

        const instanceRow = await tx
          .insert(instanceTable)
          .values({
            cores: plan.cores,
            disk: plan.disk,
            hostname: instanceHostname,
            id: randomUUID(),
            memory: plan.memory,
            networkId: network.id,
            operatingSystemId: operatingSystem.id,
            organizationId: ctx.organizationId,
            pveNode: PROXMOX_DEFAULT_NODE,
            pveVmid: nextVmid,
            resourcePlanId: plan.id,
            status: "queued",
          })
          .returning()
          .catch((error) => {
            const constraintName = "instance_pveVmid_active_idx"
            if (isUniqueConstraintError(error, constraintName)) return null
            throw error
          })

        if (!instanceRow) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create instance",
          })
        }

        const [newInstance] = instanceRow

        const ipAllocation = await tx
          .insert(ipAllocationTable)
          .values({
            gateway: network.gateway,
            id: randomUUID(),
            instanceId: newInstance.id,
            ipAddress: network.ip.split("/")[0],
            isPrimary: true,
            macAddress,
            networkId: network.id,
          })
          .returning()
          .catch((error) => {
            if (
              isUniqueConstraintError(error, "ip_allocation_ip_address_unique")
            )
              return null
            throw error
          })

        if (!ipAllocation) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `IP ${network.ip.split("/")[0]} already allocated`,
          })
        }

        const [instanceSSHKey] = await tx
          .insert(instanceSSHKeyTable)
          .values({
            id: randomUUID(),
            instanceId: newInstance.id,
            sshKeyId: input.sshKeyId,
          })
          .returning()

        if (!instanceSSHKey) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to associate SSH key with instance",
          })
        }

        // The creator manages what they create, whatever their org-wide role.
        const [creator] = await tx
          .select({ id: organizationMemberTable.id })
          .from(organizationMemberTable)
          .where(
            and(
              eq(organizationMemberTable.organizationId, ctx.organizationId),
              eq(organizationMemberTable.userId, userId),
            ),
          )

        if (!creator) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Organization not found",
          })
        }

        await tx.insert(accessBindingTable).values({
          createdByUserId: userId,
          id: randomUUID(),
          instanceId: newInstance.id,
          memberId: creator.id,
          role: "instance-owner",
        })

        await createDhcpReservation(
          network.ip.split("/")[0],
          macAddress,
          instanceHostname,
        )

        return {
          instance: {
            hostname: newInstance.hostname,
            id: newInstance.id,
            organizationId: newInstance.organizationId,
          },
          network,
        }
      })

      const { jobId } = await addProvisionJob({
        instanceId: instance.id,
        macAddress,
        network,
        plan,
        sshKeyId: input.sshKeyId,
      })

      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Provision job could not be created",
        })
      }

      await logActivity(ctx.db, "instance_created", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { instance },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return {
        instanceId: instance.id,
        jobId,
        message: "Your instance is being created.",
      }
    }),

  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/instance/{id}",
          summary: "Delete an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(
      z.object({
        instanceId: z.uuid(),
        jobId: z.string(),
        message: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const existingInstance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:delete",
      )

      if (existingInstance.deletedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Instance ${input.id} is already deleted`,
        })
      }

      const instance = await ctx.db.transaction(async (tx) => {
        const instanceRow = await tx
          .update(instanceTable)
          .set({
            deletedAt: new Date(),
            status: "pending_deletion",
          })
          .where(
            and(
              eq(instanceTable.id, input.id),
              isNull(instanceTable.deletedAt),
            ),
          )
          .returning()

        const [deletedInstance] = instanceRow
        if (!deletedInstance) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Instance ${input.id} not found or already deleted`,
          })
        }

        return deletedInstance
      })

      // Stop scheduled backups right away. The worker also skips deleted
      // instances and the boot reconcile removes leftovers, so a failure here
      // is not fatal.
      await removeBackupScheduler(instance.id).catch((error) =>
        console.warn(
          `Failed to remove backup schedule for ${instance.id}`,
          error,
        ),
      )

      const { jobId } = await addDeleteInstanceJob({
        instanceId: instance.id,
      })

      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Delete instance job could not be created",
        })
      }

      await logActivity(ctx.db, "instance_deletion_requested", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { instance },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return {
        instanceId: instance.id,
        jobId,
        message: "Your instance is being deleted.",
      }
    }),

  firewallStatus: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/firewall-rule/status",
          summary: "Get the firewall sync status for a given instance",
          tags: ["Firewall Rules"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string() }))
    .output(
      z.object({
        firewallSyncedAt: z.date().nullable(),
        firewallSyncError: z.string().nullable(),
        firewallSyncStatus: z.enum(firewallSyncStatusEnum.enumValues),
      }),
    )
    .query(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.instanceId,
        ctx.organizationId,
        ctx.session.session.userId,
        "firewall:read",
      )

      return {
        firewallSyncedAt: instance.firewallSyncedAt,
        firewallSyncError: instance.firewallSyncError,
        firewallSyncStatus: instance.firewallSyncStatus,
      }
    }),

  get: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/instance/{id}",
          summary: "Get an instance by ID",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(selectInstanceSchema)
    .query(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:read",
        { ipAllocations: true, sshKeys: true },
      )

      return instance
    }),

  getSSHKeys: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/instance/{id}/ssh-keys",
          summary: "Get all SSH keys associated with an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.array(selectSSHKeySchema))
    .query(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:read",
        { sshKeys: true },
      )

      const sshKeys = await ctx.db.query.sshKeyTable.findMany({
        where: (key, { inArray }) =>
          inArray(
            key.id,
            instance.sshKeys.map((key) => key.sshKeyId),
          ),
      })

      return sshKeys
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/instance/list",
          summary: "List all instances for the active organization",
          tags: ["Instances"],
        }),
      ),
    )
    .input(
      z.object({
        cursor: z
          .object({
            createdAt: z.date(),
            id: z.uuid(),
          })
          .nullish(),
        limit: z.int().positive().max(100),
      }),
    )
    .output(
      z.object({
        items: z.array(instanceListItemSchema),
        nextCursor: z
          .object({
            createdAt: z.date(),
            id: z.uuid(),
          })
          .nullish(),
      }),
    )
    .query(async ({ ctx, input }) => {
      // Not an error when they can see nothing: they just get an empty list.
      const access = await loadAccessInput({
        organizationId: ctx.organizationId,
        userId: ctx.session.session.userId,
      })

      if (!access) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      const visible = instanceFilter(access, "instance:read")

      if (visible.kind === "some" && visible.ids.length === 0) {
        return { items: [], nextCursor: undefined }
      }

      const instances = await ctx.db.query.instanceTable.findMany({
        limit: input.limit + 1,
        orderBy: (instances, { desc }) => desc(instances.createdAt),
        where: (i, { and, eq, inArray, notInArray }) =>
          and(
            eq(i.organizationId, ctx.organizationId),
            isNull(i.deletedAt),
            visible.kind === "some"
              ? inArray(i.id, visible.ids)
              : visible.exceptIds.length > 0
                ? notInArray(i.id, visible.exceptIds)
                : undefined,
            input.cursor
              ? or(
                  lt(i.createdAt, input.cursor.createdAt),
                  and(
                    eq(i.id, input.cursor.id),
                    eq(i.createdAt, input.cursor.createdAt),
                  ),
                )
              : undefined,
          ),
        with: {
          ipAllocations: true,
          operatingSystem: {
            columns: { name: true },
            with: {
              release: {
                columns: { version: true },
                with: {
                  family: {
                    columns: { icon: true, name: true, slug: true },
                    with: { category: { columns: { icon: true } } },
                  },
                },
              },
            },
          },
          sshKeys: true,
        },
      })

      const hasMore = instances.length > input.limit
      const items = (hasMore ? instances.slice(0, -1) : instances).map(
        (instance) => ({
          ...instance,
          permissions: [...effectivePermissions(access, instance.id)],
        }),
      )
      const lastItem = items[items.length - 1]
      const nextCursor = hasMore
        ? { createdAt: lastItem.createdAt, id: lastItem.id }
        : undefined

      return {
        items,
        nextCursor,
      }
    }),

  reboot: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{id}/reboot",
          summary: "Reboot an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const action: InstancePowerActionEnum = "reboot"

      return await powerAction(action, { ctx, input })
    }),

  setBackupEnabled: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{id}/toggle-backup",
          summary: "Toggle scheduled backups for an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ enabled: z.boolean(), id: z.string() }))
    .output(z.object({ backupEnabled: z.boolean(), id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:backup",
      )

      if (instance.deletedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Backups cannot be changed on a deleted instance",
        })
      }

      if (
        input.enabled &&
        !(await getPlatformSetting("backups.memberToggleEnabled"))
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Enabling backups is currently turned off for this platform.",
        })
      }

      if (input.enabled && !env.PROXMOX_BACKUP_STORAGE) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Backups are not configured on this platform. Please contact support.",
        })
      }

      if (instance.backupEnabled === input.enabled) {
        return { backupEnabled: instance.backupEnabled, id: instance.id }
      }

      // The database is the source of truth; the scheduler follows it.
      const [updated] = await ctx.db
        .update(instanceTable)
        .set({ backupEnabled: input.enabled })
        .where(
          and(
            eq(instanceTable.id, instance.id),
            isNull(instanceTable.deletedAt),
          ),
        )
        .returning()

      if (!updated) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Instance not found",
        })
      }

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
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { enabled: updated.backupEnabled, instance: updated },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { backupEnabled: updated.backupEnabled, id: updated.id }
    }),

  shutdown: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{id}/shutdown",
          summary: "Shutdown an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const action: InstancePowerActionEnum = "shutdown"

      return await powerAction(action, { ctx, input })
    }),

  sshStatus: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/instance/{id}/ssh-status",
          summary: "Check whether an instance accepts SSH connections",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(sshStatusSchema)
    .query(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:read",
        { ipAllocations: true },
      )

      return getSshStatus(proxmox, instance)
    }),

  start: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{id}/start",
          summary: "Start an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const action: InstancePowerActionEnum = "start"

      return await powerAction(action, { ctx, input })
    }),

  stop: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{id}/stop",
          summary: "Stop an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const action: InstancePowerActionEnum = "stop"

      return await powerAction(action, { ctx, input })
    }),

  toggleInternetAccess: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/instance/{id}/toggle-internet-access",
          summary: "Toggle internet access for an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string(), internetAccess: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:update",
        { ipAllocations: true },
      )

      const [updated] = await ctx.db
        .update(instanceTable)
        .set({
          firewallSyncStatus: "pending",
          internetAccess: sql`NOT ${instanceTable.internetAccess}`,
        })
        .where(eq(instanceTable.id, instance.id))
        .returning()

      if (!updated) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update instance",
        })
      }

      const { jobId } = await addFirewallSyncJob({ instanceId: instance.id })

      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Firewall sync job could not be created",
        })
      }

      await logActivity(ctx.db, "instance_internet_access_toggled", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { enabled: updated.internetAccess, instance },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return {
        id: updated.id,
        internetAccess: updated.internetAccess,
      }
    }),

  update: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/instance/{id}",
          summary: "Update an instance",
          tags: ["Instances"],
        }),
      ),
    )
    .input(refinedUpdateInstanceSchema)
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const instance = await getOrgInstanceOrThrow(
        input.id,
        ctx.organizationId,
        ctx.session.session.userId,
        "instance:update",
      )

      const instanceHostname = input.hostname?.toLowerCase()

      // TODO: send to update instance queue
      await proxmox.nodes
        .$(PROXMOX_DEFAULT_NODE)
        .qemu.$(Number(instance.pveVmid))
        .config.$put({
          name: instanceHostname,
        })

      return { id: input.id }
    }),
})

async function powerAction(
  action: InstancePowerActionEnum,
  opts: Pick<
    inferProcedureBuilderResolverOptions<typeof protectedProcedure>,
    "ctx"
  > & { input: { id: string } },
) {
  const { ctx, input } = opts

  const instance = await getOrgInstanceOrThrow(
    input.id,
    ctx.organizationId,
    ctx.session.session.userId,
    "instance:power",
  )

  await requestPowerAction(ctx.db, instance, action)

  await logActivity(ctx.db, "instance_power_action_requested", {
    actorId: ctx.session.session.userId,
    actorSnapshot: ctx.session.user,
    actorType: "user",
    channel: "api",
    metadata: { action, instance },
    organizationId: ctx.organizationId,
    referenceId: instance.id,
    referenceType: "instance",
  })

  return { id: instance.id }
}
