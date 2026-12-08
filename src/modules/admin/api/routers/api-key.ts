import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { eq } from "drizzle-orm"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { purgeApiKeys } from "@/modules/api-keys/services/api-key-storage"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  apiKeyCreatorTable,
  apikey as apikeyTable,
  member as memberTable,
  organization as organizationTable,
  user as userTable,
} from "@/server/db/schema"

import { adminActor, notFound } from "../../helpers"

export const adminApiKeyRouter = createTRPCRouter({
  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/api-key/list",
          summary: "List API keys across every organization",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          createdAt: z.date(),
          creator: z
            .object({ email: z.string(), id: z.string(), name: z.string() })
            .nullable(),
          creatorIsMember: z.boolean(),
          enabled: z.boolean(),
          expiresAt: z.date().nullable(),
          id: z.string(),
          lastRequest: z.date().nullable(),
          name: z.string().nullable(),
          organization: z
            .object({ id: z.string(), name: z.string() })
            .nullable(),
          requestCount: z.number(),
          start: z.string().nullable(),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const [rows, memberships] = await Promise.all([
        ctx.db
          .select({
            createdAt: apikeyTable.createdAt,
            creatorEmail: userTable.email,
            creatorId: userTable.id,
            creatorName: userTable.name,
            enabled: apikeyTable.enabled,
            expiresAt: apikeyTable.expiresAt,
            id: apikeyTable.id,
            lastRequest: apikeyTable.lastRequest,
            name: apikeyTable.name,
            orgId: organizationTable.id,
            orgName: organizationTable.name,
            requestCount: apikeyTable.requestCount,
            start: apikeyTable.start,
          })
          .from(apikeyTable)
          .leftJoin(
            apiKeyCreatorTable,
            eq(apiKeyCreatorTable.apiKeyId, apikeyTable.id),
          )
          .leftJoin(userTable, eq(userTable.id, apiKeyCreatorTable.userId))
          .leftJoin(
            organizationTable,
            eq(organizationTable.id, apikeyTable.referenceId),
          ),
        ctx.db
          .select({
            orgId: memberTable.organizationId,
            userId: memberTable.userId,
          })
          .from(memberTable),
      ])

      const memberSet = new Set(
        memberships.map((m) => `${m.orgId}:${m.userId}`),
      )

      return rows
        .map((row) => ({
          createdAt: row.createdAt,
          creator: row.creatorId
            ? {
                email: row.creatorEmail ?? "",
                id: row.creatorId,
                name: row.creatorName ?? "",
              }
            : null,
          creatorIsMember:
            !!row.creatorId && memberSet.has(`${row.orgId}:${row.creatorId}`),
          enabled: row.enabled ?? true,
          expiresAt: row.expiresAt,
          id: row.id,
          lastRequest: row.lastRequest,
          name: row.name,
          organization: row.orgId
            ? { id: row.orgId, name: row.orgName ?? "" }
            : null,
          requestCount: row.requestCount ?? 0,
          start: row.start,
        }))
        .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    }),

  revoke: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/api-key/{id}/revoke",
          summary: "Revoke (delete) any API key",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [key] = await ctx.db
        .select({
          id: apikeyTable.id,
          key: apikeyTable.key,
          name: apikeyTable.name,
          referenceId: apikeyTable.referenceId,
        })
        .from(apikeyTable)
        .where(eq(apikeyTable.id, input.id))

      if (!key) notFound("API key")

      await purgeApiKeys(ctx.db, [key])

      await logActivity(ctx.db, "api_key_revoked", {
        ...adminActor(ctx),
        metadata: { keyName: key.name ?? "Unnamed key" },
        organizationId: key.referenceId,
        referenceId: ctx.session.user.id,
        referenceType: "user",
      })

      return { id: key.id }
    }),
})
