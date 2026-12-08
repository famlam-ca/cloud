import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, count, eq, isNotNull, isNull } from "drizzle-orm"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { adminActor, notFound } from "@/modules/admin/helpers"
import { purgeApiKeys } from "@/modules/api-keys/services/api-key-storage"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  apikey as apikeyTable,
  instanceStatusEnum,
  instanceTable,
  invitation as invitationTable,
  organization as organizationTable,
  sshKeyTable,
  user as userTable,
} from "@/server/db/schema"

const orgRowSchema = z.object({
  createdAt: z.date(),
  id: z.string(),
  instanceCount: z.number(),
  logo: z.string().nullable(),
  memberCount: z.number(),
  name: z.string(),
  owners: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
  slug: z.string(),
})

function isOwner(role: string) {
  return role.split(",").some((r) => r.trim() === "owner")
}

export const adminOrganizationRouter = createTRPCRouter({
  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/orgs/{id}/delete",
          summary: "Delete an organization that has no active resources",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const org = await ctx.db.query.organization.findFirst({
        where: (org, { eq }) => eq(org.id, input.id),
      })
      if (!org) notFound("Organization")

      // Same rule as the Better Auth hook members go through.
      const live = await ctx.db.$count(
        instanceTable,
        and(
          eq(instanceTable.organizationId, org.id),
          isNull(instanceTable.deletedAt),
        ),
      )
      if (live > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Delete all active resources before deleting this organization",
        })
      }

      // Every user needs an organization to land in
      const members = await ctx.db.query.member.findMany({
        columns: { userId: true },
        where: (m, { eq }) => eq(m.organizationId, org.id),
        with: {
          user: {
            columns: { defaultOrganizationId: true, name: true },
            with: { members: { columns: { organizationId: true } } },
          },
        },
      })

      const stranded = members.filter((m) =>
        m.user.members.every((other) => other.organizationId === org.id),
      )
      if (stranded.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `${stranded.map((m) => m.user.name).join(", ")} would be left without an organization.`,
        })
      }

      const keys = await ctx.db
        .select({
          id: apikeyTable.id,
          key: apikeyTable.key,
          referenceId: apikeyTable.referenceId,
        })
        .from(apikeyTable)
        .where(eq(apikeyTable.referenceId, org.id))

      await purgeApiKeys(ctx.db, keys)

      await ctx.db.transaction(async (tx) => {
        // Point anyone who defaults to this org at one they are still in.
        for (const m of members) {
          if (m.user.defaultOrganizationId !== org.id) continue
          const next = m.user.members.find(
            (other) => other.organizationId !== org.id,
          )
          await tx
            .update(userTable)
            .set({ defaultOrganizationId: next?.organizationId ?? null })
            .where(eq(userTable.id, m.userId))
        }
        await tx
          .delete(instanceTable)
          .where(
            and(
              eq(instanceTable.organizationId, org.id),
              isNotNull(instanceTable.deletedAt),
            ),
          )
        await tx
          .delete(organizationTable)
          .where(eq(organizationTable.id, org.id))
      })

      // The org's own activity is gone with it, so this is platform-level.
      await logActivity(ctx.db, "organization_deleted", {
        ...adminActor(ctx),
        metadata: { name: org.name },
        organizationId: null,
        referenceId: org.id,
        referenceType: "organization",
      })

      return { id: org.id }
    }),

  get: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/organization/{id}",
          summary: "Get an organization with members and instances",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(
      orgRowSchema.extend({
        apiKeyCount: z.number(),
        instances: z.array(
          z.object({
            createdAt: z.date(),
            hostname: z.string(),
            id: z.string(),
            status: z.enum(instanceStatusEnum.enumValues),
          }),
        ),
        members: z.array(
          z.object({
            email: z.string(),
            id: z.string(),
            image: z.string().nullable(),
            joinedAt: z.date(),
            name: z.string(),
            role: z.string(),
            userId: z.string(),
          }),
        ),
        pendingInvitationCount: z.number(),
        sshKeyCount: z.number(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const org = await ctx.db.query.organization.findFirst({
        where: (o, { eq }) => eq(o.id, input.id),
        with: { members: { with: { user: true } } },
      })
      if (!org) notFound("Organization")

      const [instances, sshKeyCount, apiKeyCount, pendingInvitationCount] =
        await Promise.all([
          ctx.db.query.instanceTable.findMany({
            columns: {
              createdAt: true,
              hostname: true,
              id: true,
              status: true,
            },
            orderBy: (i, { desc }) => desc(i.createdAt),
            where: (i, { and, eq, isNull }) =>
              and(eq(i.organizationId, org.id), isNull(i.deletedAt)),
          }),
          ctx.db.$count(sshKeyTable, eq(sshKeyTable.organizationId, org.id)),
          ctx.db.$count(apikeyTable, eq(apikeyTable.referenceId, org.id)),
          ctx.db.$count(
            invitationTable,
            and(
              eq(invitationTable.organizationId, org.id),
              eq(invitationTable.status, "pending"),
            ),
          ),
        ])

      const members = org.members.map((m) => ({
        email: m.user.email,
        id: m.id,
        image: m.user.image,
        joinedAt: m.createdAt,
        name: m.user.name,
        role: m.role,
        userId: m.userId,
      }))

      return {
        apiKeyCount,
        createdAt: org.createdAt,
        id: org.id,
        instanceCount: instances.length,
        instances,
        logo: org.logo,
        memberCount: members.length,
        members,
        name: org.name,
        owners: members
          .filter((m) => isOwner(m.role))
          .map((m) => ({ id: m.userId, name: m.name })),
        pendingInvitationCount,
        slug: org.slug,
        sshKeyCount,
      }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/orgs/list",
          summary: "List every organization",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(orgRowSchema))
    .query(async ({ ctx }) => {
      const [orgs, instances] = await Promise.all([
        ctx.db.query.organization.findMany({
          orderBy: (o, { asc }) => asc(o.name),
          with: {
            members: {
              columns: { role: true, userId: true },
              with: { user: { columns: { name: true } } },
            },
          },
        }),
        ctx.db
          .select({ count: count(), id: instanceTable.organizationId })
          .from(instanceTable)
          .where(isNull(instanceTable.deletedAt))
          .groupBy(instanceTable.organizationId),
      ])

      return orgs.map((org) => ({
        createdAt: org.createdAt,
        id: org.id,
        instanceCount: instances.find((i) => i.id === org.id)?.count ?? 0,
        logo: org.logo,
        memberCount: org.members.length,
        name: org.name,
        owners: org.members
          .filter((m) => isOwner(m.role))
          .map((m) => ({ id: m.userId, name: m.user.name })),
        slug: org.slug,
      }))
    }),

  rename: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/orgs/{id}/rename",
          summary: "Rename an organization (the slug stays the same)",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string(), name: z.string().trim().min(1).max(60) }))
    .output(z.object({ id: z.string(), name: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const org = await ctx.db.query.organization.findFirst({
        where: (o, { eq }) => eq(o.id, input.id),
      })
      if (!org) notFound("Organization")
      if (org.name === input.name) return { id: org.id, name: org.name }

      await ctx.db
        .update(organizationTable)
        .set({ name: input.name })
        .where(eq(organizationTable.id, org.id))

      await logActivity(ctx.db, "organization_renamed", {
        ...adminActor(ctx),
        metadata: { from: org.name, to: input.name },
        organizationId: org.id,
        referenceId: org.id,
        referenceType: "organization",
      })

      return { id: org.id, name: input.name }
    }),
})
