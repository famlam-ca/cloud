import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, desc, eq } from "drizzle-orm"
import * as z from "zod"

import { GLOBAL_API_KEY_CONFIG_ID } from "@/constants/auth"
import type { activityUserSchema } from "@/modules/activity/schemas/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { auth } from "@/server/auth"
import {
  apiKeyCreatorTable,
  apikey as apiKeyTable,
  member as organizationMemberTable,
  user as userTable,
} from "@/server/db/schema"
import { assertCan } from "@/server/permissions/guard"
import { loadAccessInput } from "@/server/permissions/load"
import { can } from "@/server/permissions/resolve"

const keySchema = z.object({
  createdAt: z.date(),
  creator: z.object({ id: z.string(), name: z.string() }).nullable(),
  creatorActive: z.boolean(),
  enabled: z.boolean(),
  expired: z.boolean(),
  expiresAt: z.date().nullable(),
  id: z.string(),
  lastRequest: z.date().nullable(),
  name: z.string().nullable(),
  own: z.boolean(),
  start: z.string().nullable(),
})

function actor(ctx: {
  session: {
    session: { userId: string }
    user: z.infer<typeof activityUserSchema>
  }
}) {
  return {
    actorId: ctx.session.session.userId,
    actorSnapshot: ctx.session.user,
    actorType: "user" as const,
    channel: "api" as const,
  }
}

/** Keys can not be used to mint, list or revoke keys. */
function rejectKeyAuth(viaApiKey: boolean) {
  if (viaApiKey) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "API keys cannot manage API keys. Sign in to do this.",
    })
  }
}

export const apiKeyRouter = createTRPCRouter({
  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/api-key/create",
          summary: "Create an API key for the organization",
          tags: ["API Keys"],
        }),
      ),
    )
    .input(
      z.object({
        expiresInDays: z.number().int().min(1).max(365).nullish(),
        name: z.string().trim().min(1).max(60),
      }),
    )
    .output(z.object({ id: z.string(), key: z.string() }))
    .mutation(async ({ ctx, input }) => {
      rejectKeyAuth(ctx.viaApiKey)
      const userId = ctx.session.session.userId

      await assertCan({
        organizationId: ctx.organizationId,
        permission: "apiKey:create",
        userId,
      })

      const created = await auth.api.createApiKey({
        body: {
          configId: GLOBAL_API_KEY_CONFIG_ID,
          expiresIn: input.expiresInDays
            ? input.expiresInDays * 24 * 60 * 60
            : undefined,
          name: input.name,
          organizationId: ctx.organizationId,
          userId,
        },
      })

      await ctx.db.insert(apiKeyCreatorTable).values({
        apiKeyId: created.id,
        userId,
      })

      await logActivity(ctx.db, "api_key_created", {
        ...actor(ctx),
        metadata: { keyName: input.name },
        organizationId: ctx.organizationId,
        referenceId: userId,
        referenceType: "user",
      })

      return { id: created.id, key: created.key }
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/api-key/list",
          summary: "List the organization's API keys you are allowed to see",
          tags: ["API Keys"],
        }),
      ),
    )
    .output(z.array(keySchema))
    .query(async ({ ctx }) => {
      rejectKeyAuth(ctx.viaApiKey)
      const userId = ctx.session.session.userId

      const access = await loadAccessInput({
        organizationId: ctx.organizationId,
        userId,
      })

      if (!access) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      // Seeing keys is org-wide, but everyone can see the keys they made.
      const seeAll = can(access, "apiKey:read")

      const rows = await ctx.db
        .select({
          createdAt: apiKeyTable.createdAt,
          creatorId: apiKeyCreatorTable.userId,
          creatorMember: organizationMemberTable.id,
          creatorName: userTable.name,
          enabled: apiKeyTable.enabled,
          expiresAt: apiKeyTable.expiresAt,
          id: apiKeyTable.id,
          lastRequest: apiKeyTable.lastRequest,
          name: apiKeyTable.name,
          start: apiKeyTable.start,
        })
        .from(apiKeyTable)
        .leftJoin(
          apiKeyCreatorTable,
          eq(apiKeyCreatorTable.apiKeyId, apiKeyTable.id),
        )
        .leftJoin(userTable, eq(userTable.id, apiKeyCreatorTable.userId))
        .leftJoin(
          organizationMemberTable,
          and(
            eq(organizationMemberTable.userId, apiKeyCreatorTable.userId),
            eq(organizationMemberTable.organizationId, ctx.organizationId),
          ),
        )
        .where(
          and(
            eq(apiKeyTable.referenceId, ctx.organizationId),
            eq(apiKeyTable.configId, GLOBAL_API_KEY_CONFIG_ID),
            seeAll ? undefined : eq(apiKeyCreatorTable.userId, userId),
          ),
        )
        .orderBy(desc(apiKeyTable.createdAt))

      return rows.map((row) => ({
        createdAt: row.createdAt,
        creator:
          row.creatorId && row.creatorName
            ? { id: row.creatorId, name: row.creatorName }
            : null,
        creatorActive: row.creatorMember !== null,
        enabled: row.enabled ?? true,
        expired: row.expiresAt ? row.expiresAt < new Date() : false,
        expiresAt: row.expiresAt,
        id: row.id,
        lastRequest: row.lastRequest,
        name: row.name,
        own: row.creatorId === userId,
        start: row.start,
      }))
    }),

  revoke: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/api-key/{id}/revoke",
          summary: "Revoke (delete) an API key",
          tags: ["API Keys"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      rejectKeyAuth(ctx.viaApiKey)
      const userId = ctx.session.session.userId

      const access = await loadAccessInput({
        organizationId: ctx.organizationId,
        userId,
      })
      const notFound = new TRPCError({
        code: "NOT_FOUND",
        message: "API key not found",
      })
      if (!access) throw notFound

      const [key] = await ctx.db
        .select({
          creatorId: apiKeyCreatorTable.userId,
          id: apiKeyTable.id,
          name: apiKeyTable.name,
        })
        .from(apiKeyTable)
        .leftJoin(
          apiKeyCreatorTable,
          eq(apiKeyCreatorTable.apiKeyId, apiKeyTable.id),
        )
        .where(
          and(
            eq(apiKeyTable.id, input.id),
            eq(apiKeyTable.referenceId, ctx.organizationId),
            eq(apiKeyTable.configId, GLOBAL_API_KEY_CONFIG_ID),
          ),
        )

      // Keys you ca not see look like they do not exist. You can always revoke
      // your own key; revoking someone else's needs the permission.
      const own = key?.creatorId === userId
      if (!key || (!own && !can(access, "apiKey:read"))) throw notFound
      if (!own && !can(access, "apiKey:revoke")) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Missing permission: apiKey:revoke",
        })
      }

      await auth.api.deleteApiKey({
        body: { configId: GLOBAL_API_KEY_CONFIG_ID, keyId: key.id },
        headers: ctx.headers,
      })

      await logActivity(ctx.db, "api_key_revoked", {
        ...actor(ctx),
        metadata: { keyName: key.name ?? "Unnamed key" },
        organizationId: ctx.organizationId,
        referenceId: userId,
        referenceType: "user",
      })

      return { success: true }
    }),
})
