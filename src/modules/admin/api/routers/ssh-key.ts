import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { count, eq, isNull } from "drizzle-orm"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  instanceSSHKeyTable,
  instanceTable,
  sshKeyTable,
  sshKeyTypeEnum,
} from "@/server/db/schema"

import { adminActor, notFound } from "../../helpers"

export const adminSSHKeyRouter = createTRPCRouter({
  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/ssh-key/{id}",
          summary: "Delete any SSH key",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Instances that used it keep the key in their cloud-init user; this only
      // removes it from the platform (same as members deleting it).
      const [sshKey] = await ctx.db
        .delete(sshKeyTable)
        .where(eq(sshKeyTable.id, input.id))
        .returning()
      if (!sshKey) notFound("SSH key")

      await logActivity(ctx.db, "ssh_key_deleted", {
        ...adminActor(ctx),
        metadata: {},
        organizationId: sshKey.organizationId,
        referenceId: sshKey.id,
        referenceType: "ssh_key",
      })

      return { id: sshKey.id }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/ssh-key/list",
          summary: "List SSH keys across every organization",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          createdAt: z.date(),
          fingerprint: z.string(),
          id: z.string(),
          instanceCount: z.number(),
          name: z.string(),
          organization: z.object({ id: z.string(), name: z.string() }),
          owner: z.object({
            email: z.string(),
            id: z.string(),
            name: z.string(),
          }),
          type: z.enum(sshKeyTypeEnum.enumValues),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const [keys, usage] = await Promise.all([
        ctx.db.query.sshKeyTable.findMany({
          orderBy: (k, { desc }) => desc(k.createdAt),
          with: {
            organization: { columns: { id: true, name: true } },
            user: { columns: { email: true, id: true, name: true } },
          },
        }),
        ctx.db
          .select({ count: count(), id: instanceSSHKeyTable.sshKeyId })
          .from(instanceSSHKeyTable)
          .innerJoin(
            instanceTable,
            eq(instanceTable.id, instanceSSHKeyTable.instanceId),
          )
          .where(isNull(instanceTable.deletedAt))
          .groupBy(instanceSSHKeyTable.sshKeyId),
      ])

      return keys.map((key) => ({
        createdAt: key.createdAt,
        fingerprint: key.fingerprint,
        id: key.id,
        instanceCount: usage.find((u) => u.id === key.id)?.count ?? 0,
        name: key.name,
        organization: key.organization,
        owner: key.user,
        type: key.type,
      }))
    }),
})
