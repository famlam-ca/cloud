import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, eq } from "drizzle-orm"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { addFirewallSyncJob } from "@/modules/instances/queues/firewall-sync-queue"
import {
  getOrgSecurityGroupOrThrow,
  listInstanceSecurityGroups,
} from "@/modules/security-groups/queries/security-group"
import { instanceSecurityGroupSchema } from "@/modules/security-groups/schemas/security-group"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { instanceSecurityGroupTable, instanceTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { isUniqueConstraintError } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"

const attachmentInput = z.object({
  instanceId: z.string(),
  securityGroupId: z.string(),
})

/** Instances in these states are on their way out; their firewall is frozen. */
const FROZEN_STATUSES = new Set(["deleted", "deleting", "pending_deletion"])

/**
 * Attaching or detaching changes the instance's firewall, so it needs
 * `firewall:write` on that instance. Picking a group also needs
 * `securityGroup:read` for the organization. Both the instance and the group
 * must belong to the caller's organization; anything else is NOT_FOUND.
 */
async function loadForChange(
  ctx: {
    db: DB
    organizationId: string
    session: { session: { userId: string } }
  },
  input: z.infer<typeof attachmentInput>,
) {
  const userId = ctx.session.session.userId

  await assertCan({
    instanceId: input.instanceId,
    organizationId: ctx.organizationId,
    permission: "firewall:write",
    userId,
  })
  await assertCan({
    organizationId: ctx.organizationId,
    permission: "securityGroup:read",
    userId,
  })

  const [instance, group] = await Promise.all([
    getInstance(ctx.db, input.instanceId),
    getOrgSecurityGroupOrThrow(input.securityGroupId, ctx.organizationId),
  ])

  if (FROZEN_STATUSES.has(instance.status)) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "This instance is being deleted, so its firewall cannot change",
    })
  }

  return { group, instance }
}

async function getInstance(db: DB, instanceId: string) {
  const instance = await db.query.instanceTable.findFirst({
    columns: { hostname: true, id: true, organizationId: true, status: true },
    where: (i, { eq }) => eq(i.id, instanceId),
  })
  if (!instance) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Instance not found",
    })
  }
  return instance
}

/** The instance's rules changed; rebuild them in Proxmox. */
async function queueInstanceSync(instanceId: string) {
  const { jobId } = await addFirewallSyncJob({ instanceId })
  if (!jobId) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Firewall sync job could not be created",
    })
  }
}

export const securityGroupAttachmentRouter = createTRPCRouter({
  attach: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/security-group-attachment/attach",
          summary: "Attach a security group to an instance",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(attachmentInput)
    .output(z.object({ instanceId: z.string(), securityGroupId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { group, instance } = await loadForChange(ctx, input)

      try {
        await ctx.db.transaction(async (tx) => {
          await tx.insert(instanceSecurityGroupTable).values({
            instanceId: instance.id,
            organizationId: ctx.organizationId,
            securityGroupId: group.id,
          })
          await tx
            .update(instanceTable)
            .set({ firewallSyncStatus: "pending" })
            .where(eq(instanceTable.id, instance.id))
        })
      } catch (error) {
        if (
          isUniqueConstraintError(
            error,
            "instance_security_group_instance_id_security_group_id_pk",
          )
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This security group is already attached",
          })
        }
        throw error
      }

      await queueInstanceSync(instance.id)

      await logActivity(ctx.db, "security_group_attached", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: {
          groupName: group.name,
          instance: {
            hostname: instance.hostname,
            id: instance.id,
            organizationId: instance.organizationId,
          },
          securityGroupId: group.id,
        },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { instanceId: instance.id, securityGroupId: group.id }
    }),

  detach: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/security-group-attachment/detach",
          summary: "Detach a security group from an instance",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(attachmentInput)
    .output(z.object({ instanceId: z.string(), securityGroupId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { group, instance } = await loadForChange(ctx, input)

      const removed = await ctx.db.transaction(async (tx) => {
        const rows = await tx
          .delete(instanceSecurityGroupTable)
          .where(
            and(
              eq(instanceSecurityGroupTable.instanceId, instance.id),
              eq(instanceSecurityGroupTable.securityGroupId, group.id),
            ),
          )
          .returning()
        if (rows.length > 0) {
          await tx
            .update(instanceTable)
            .set({ firewallSyncStatus: "pending" })
            .where(eq(instanceTable.id, instance.id))
        }
        return rows.length
      })

      if (removed === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "This security group is not attached to the instance",
        })
      }

      await queueInstanceSync(instance.id)

      await logActivity(ctx.db, "security_group_detached", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: {
          groupName: group.name,
          instance: {
            hostname: instance.hostname,
            id: instance.id,
            organizationId: instance.organizationId,
          },
          securityGroupId: group.id,
        },
        organizationId: ctx.organizationId,
        referenceId: instance.id,
        referenceType: "instance",
      })

      return { instanceId: instance.id, securityGroupId: group.id }
    }),

  listForInstance: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/security-group-attachment/list",
          summary:
            "List the security groups attached to an instance, in evaluation order",
          tags: ["Security Groups"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string() }))
    .output(z.array(instanceSecurityGroupSchema))
    .query(async ({ ctx, input }) => {
      await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "firewall:read",
        userId: ctx.session.session.userId,
      })

      return listInstanceSecurityGroups(input.instanceId)
    }),
})
