import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, eq, inArray, isNotNull } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { getProxmoxClient } from "@/lib/proxmox"
import { logActivity } from "@/modules/activity/services/activity"
import {
  getOrgSecurityGroupOrThrow,
  getSecurityGroupSummaryOrThrow,
  listAttachedInstances,
  listSecurityGroupSummaries,
} from "@/modules/security-groups/queries/security-group"
import { addSecurityGroupSyncJob } from "@/modules/security-groups/queues/security-group-sync-queue"
import {
  attachedInstanceSchema,
  createSecurityGroupSchema,
  securityGroupSummarySchema,
  updateSecurityGroupSchema,
} from "@/modules/security-groups/schemas/security-group"
import {
  createProxmoxSecurityGroup,
  deleteProxmoxSecurityGroup,
} from "@/modules/security-groups/services/proxmox-group"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import {
  instanceSecurityGroupTable,
  instanceTable,
  securityGroupTable,
} from "@/server/db/schema"
import {
  isForeignKeyViolationError,
  isUniqueConstraintError,
} from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"
import { can } from "@/server/permissions/resolve"

const proxmox = getProxmoxClient()

const NAME_TAKEN_MESSAGE = "A security group with this name already exists"

function stillAttachedMessage(visible: string[], hiddenCount: number) {
  const names = [...visible]
  if (hiddenCount > 0) {
    names.push(`${hiddenCount} other instance${hiddenCount === 1 ? "" : "s"}`)
  }
  return `Detach this security group from ${names.join(", ")} before deleting it.`
}

export const securityGroupRouter = createTRPCRouter({
  attachments: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/security-group/{id}/attachments",
          summary:
            "List the instances a security group is attached to (only those you can see)",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(
      z.object({
        hiddenCount: z.number(),
        instances: z.array(attachedInstanceSchema),
      }),
    )
    .query(async ({ ctx, input }) => {
      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:read",
        userId: ctx.session.session.userId,
      })
      await getOrgSecurityGroupOrThrow(input.id, ctx.organizationId)

      const attached = await listAttachedInstances(ctx.db, input.id)
      const instances = attached.filter((i) =>
        can(access, "instance:read", i.id),
      )

      return { hiddenCount: attached.length - instances.length, instances }
    }),

  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/security-group/create",
          summary: "Create a security group",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(createSecurityGroupSchema)
    .output(securityGroupSummarySchema)
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:create",
        userId: ctx.session.session.userId,
      })

      const taken = await ctx.db.query.securityGroupTable.findFirst({
        columns: { id: true },
        where: (g, { and, eq }) =>
          and(eq(g.organizationId, ctx.organizationId), eq(g.name, input.name)),
      })
      if (taken) {
        throw new TRPCError({
          code: "CONFLICT",
          message: NAME_TAKEN_MESSAGE,
        })
      }

      const id = randomUUID()

      // The Proxmox group exists before the row does, so it can be attached
      // (and referenced by instances) as soon as anyone can see it.
      const pveName = await createProxmoxSecurityGroup(proxmox, id)

      try {
        await ctx.db.insert(securityGroupTable).values({
          description: input.description || null,
          id,
          name: input.name,
          organizationId: ctx.organizationId,
          pveName,
          syncedAt: new Date(),
          syncStatus: "synced",
        })
      } catch (error) {
        await deleteProxmoxSecurityGroup(proxmox, pveName).catch((e) =>
          console.error("Failed to remove orphaned Proxmox group", pveName, e),
        )
        if (isUniqueConstraintError(error, "security_group_name_idx")) {
          throw new TRPCError({
            code: "CONFLICT",
            message: NAME_TAKEN_MESSAGE,
          })
        }
        throw error
      }

      await logActivity(ctx.db, "security_group_created", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: input.name },
        organizationId: ctx.organizationId,
        referenceId: id,
        referenceType: "security_group",
      })

      return getSecurityGroupSummaryOrThrow(id, ctx.organizationId)
    }),

  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/security-group/{id}",
          summary:
            "Delete a security group that is not attached to any instance",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:delete",
        userId: ctx.session.session.userId,
      })
      const group = await getOrgSecurityGroupOrThrow(
        input.id,
        ctx.organizationId,
      )

      const attached = await listAttachedInstances(ctx.db, group.id)
      if (attached.length > 0) {
        const visible = attached
          .filter((i) => can(access, "instance:read", i.id))
          .map((i) => i.hostname)
        throw new TRPCError({
          code: "CONFLICT",
          message: stillAttachedMessage(
            visible,
            attached.length - visible.length,
          ),
        })
      }

      try {
        await ctx.db.transaction(async (tx) => {
          // Attachments left on deleted instances don't block deletion.
          const deletedInstances = tx
            .select({ id: instanceTable.id })
            .from(instanceTable)
            .where(isNotNull(instanceTable.deletedAt))
          await tx
            .delete(instanceSecurityGroupTable)
            .where(
              and(
                eq(instanceSecurityGroupTable.securityGroupId, group.id),
                inArray(
                  instanceSecurityGroupTable.instanceId,
                  deletedInstances,
                ),
              ),
            )
          await tx
            .delete(securityGroupTable)
            .where(eq(securityGroupTable.id, group.id))
        })
      } catch (error) {
        // attached by someone else since the check above
        if (
          isForeignKeyViolationError(
            error,
            "instance_security_group_security_group_fk",
          )
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "This security group was just attached to an instance. Detach it before deleting it.",
          })
        }
        throw error
      }

      // The row is gone, so the worker deletes the Proxmox group.
      await addSecurityGroupSyncJob({
        organizationId: group.organizationId,
        pveName: group.pveName,
        securityGroupId: group.id,
      })

      await logActivity(ctx.db, "security_group_deleted", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: group.name },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return { id: group.id }
    }),

  get: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/security-group/{id}",
          summary: "Get a security group",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(securityGroupSummarySchema)
    .query(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:read",
        userId: ctx.session.session.userId,
      })

      return getSecurityGroupSummaryOrThrow(input.id, ctx.organizationId)
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/security-group/list",
          summary: "List the organization's security groups",
          tags: ["Security Groups"],
        }),
      ),
    )
    .output(z.array(securityGroupSummarySchema))
    .query(async ({ ctx }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:read",
        userId: ctx.session.session.userId,
      })

      return listSecurityGroupSummaries(ctx.organizationId)
    }),

  retrySync: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/security-group/{id}/retry-sync",
          summary: "Retry pushing a security group's rules to Proxmox",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string(), jobId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:update",
        userId: ctx.session.session.userId,
      })
      const group = await getOrgSecurityGroupOrThrow(
        input.id,
        ctx.organizationId,
      )

      await ctx.db
        .update(securityGroupTable)
        .set({ syncStatus: "pending" })
        .where(eq(securityGroupTable.id, group.id))

      const { jobId } = await addSecurityGroupSyncJob({
        organizationId: group.organizationId,
        pveName: group.pveName,
        securityGroupId: group.id,
      })

      if (!jobId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Security group sync job could not be created",
        })
      }

      await logActivity(ctx.db, "security_group_sync_retry_requested", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: group.name },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return { id: group.id, jobId }
    }),

  update: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/security-group/{id}",
          summary: "Rename a security group or change its description",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(updateSecurityGroupSchema)
    .output(securityGroupSummarySchema)
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "securityGroup:update",
        userId: ctx.session.session.userId,
      })
      const group = await getOrgSecurityGroupOrThrow(
        input.id,
        ctx.organizationId,
      )

      const name = input.name ?? group.name
      const description =
        input.description === undefined
          ? group.description
          : input.description || null

      if (name === group.name && description === group.description) {
        return getSecurityGroupSummaryOrThrow(group.id, ctx.organizationId)
      }

      try {
        await ctx.db
          .update(securityGroupTable)
          .set({ description, name })
          .where(eq(securityGroupTable.id, group.id))
      } catch (error) {
        if (isUniqueConstraintError(error, "security_group_name_idx")) {
          throw new TRPCError({
            code: "CONFLICT",
            message: NAME_TAKEN_MESSAGE,
          })
        }
        throw error
      }

      await logActivity(ctx.db, "security_group_updated", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: {
          descriptionChanged: description !== group.description,
          from: group.name,
          name,
        },
        organizationId: ctx.organizationId,
        referenceId: group.id,
        referenceType: "security_group",
      })

      return getSecurityGroupSummaryOrThrow(group.id, ctx.organizationId)
    }),
})
