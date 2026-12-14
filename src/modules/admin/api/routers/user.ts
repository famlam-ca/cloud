import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { APIError } from "better-auth/api"
import { count, eq, like } from "drizzle-orm"
import * as z from "zod"

import { expiresInSeconds, expiryInputSchema } from "@/lib/expiry"
import { toTRPCError } from "@/lib/to-trpc-error"
import { logActivity } from "@/modules/activity/services/activity"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import { auth } from "@/server/auth"
import { isPlatformAdmin } from "@/server/auth/utils"
import {
  apiKeyCreatorTable,
  member,
  sshKeyTable,
  user as userTable,
} from "@/server/db/schema"

import { adminActor, notFound } from "../../helpers"

const platformRoleSchema = z.enum(["admin", "user"])

const userRowSchema = z.object({
  banExpires: z.date().nullable(),
  banned: z.boolean(),
  banReason: z.string().nullable(),
  createdAt: z.date(),
  email: z.string(),
  id: z.string(),
  image: z.string().nullable(),
  isAdmin: z.boolean(),
  name: z.string(),
  organizationCount: z.number(),
  role: z.string().nullable(),
})

/** Better Auth's admin endpoints act on the caller's session cookie. */
function requireSessionAuth(viaApiKey: boolean) {
  if (viaApiKey) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Sign in to manage users; API keys can't do this.",
    })
  }
}

async function callAuth<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    if (error instanceof APIError) throw toTRPCError(error)
    throw error
  }
}

export const adminUserRouter = createTRPCRouter({
  ban: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/user/{id}/ban",
          summary: "Ban a user and sign them out",
          tags: ["Admin"],
        }),
      ),
    )
    .input(
      z.object({
        ...expiryInputSchema(365),
        id: z.string(),
        reason: z.string().trim().max(200).nullish(),
      }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      requireSessionAuth(ctx.viaApiKey)
      if (input.id === ctx.session.user.id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You can't ban yourself",
        })
      }

      const banExpiresIn = expiresInSeconds(input, { maxDays: 365 })

      const target = await ctx.db.query.user.findFirst({
        where: (u, { eq }) => eq(u.id, input.id),
      })
      if (!target) notFound("User")

      // Banning also revokes their sessions; their API keys stop working
      // because key auth rejects banned creators.
      await callAuth(
        auth.api.banUser({
          body: {
            banExpiresIn,
            banReason: input.reason || undefined,
            userId: input.id,
          },
          headers: ctx.headers,
        }),
      )

      await logActivity(ctx.db, "user_banned", {
        ...adminActor(ctx),
        metadata: { name: target.name, reason: input.reason ?? null },
        referenceId: target.id,
        referenceType: "user",
      })

      return { id: target.id }
    }),

  get: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/user/{id}",
          summary: "Get a user with memberships and sessions",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(
      userRowSchema.extend({
        apiKeyCount: z.number(),
        memberships: z.array(
          z.object({
            joinedAt: z.date(),
            organization: z.object({
              id: z.string(),
              name: z.string(),
              slug: z.string(),
            }),
            role: z.string(),
          }),
        ),
        sessions: z.array(
          z.object({
            createdAt: z.date(),
            expiresAt: z.date(),
            id: z.string(),
            ipAddress: z.string().nullable(),
            userAgent: z.string().nullable(),
          }),
        ),
        sessionsError: z.string().nullable(),
        sshKeyCount: z.number(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const target = await ctx.db.query.user.findFirst({
        where: (u, { eq }) => eq(u.id, input.id),
        with: {
          members: {
            with: {
              organization: { columns: { id: true, name: true, slug: true } },
            },
          },
        },
      })
      if (!target) notFound("User")

      const [sshKeyCount, apiKeyCount] = await Promise.all([
        ctx.db.$count(sshKeyTable, eq(sshKeyTable.userId, target.id)),
        ctx.db.$count(
          apiKeyCreatorTable,
          eq(apiKeyCreatorTable.userId, target.id),
        ),
      ])

      // Sessions live in Redis, so only Better Auth can list them, and only
      // for a request that carries a signed-in session.
      let sessions: {
        createdAt: Date
        expiresAt: Date
        id: string
        ipAddress: string | null
        userAgent: string | null
      }[] = []
      let sessionsError: string | null = null
      if (ctx.viaApiKey) {
        sessionsError = "Sessions are only listed for signed-in requests"
      } else {
        try {
          const result = await auth.api.listUserSessions({
            body: { userId: target.id },
            headers: ctx.headers,
          })
          sessions = result.sessions.map((s) => ({
            createdAt: new Date(s.createdAt),
            expiresAt: new Date(s.expiresAt),
            id: s.id,
            ipAddress: s.ipAddress ?? null,
            userAgent: s.userAgent ?? null,
          }))
        } catch (error) {
          sessionsError =
            error instanceof Error ? error.message : "Could not load sessions"
        }
      }

      return {
        apiKeyCount,
        banExpires: target.banExpires,
        banned: !!target.banned,
        banReason: target.banReason,
        createdAt: target.createdAt,
        email: target.email,
        id: target.id,
        image: target.image,
        isAdmin: isPlatformAdmin(target.role),
        memberships: target.members.map((m) => ({
          joinedAt: m.createdAt,
          organization: m.organization,
          role: m.role,
        })),
        name: target.name,
        organizationCount: target.members.length,
        role: target.role,
        sessions,
        sessionsError,
        sshKeyCount,
      }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/user/list",
          summary: "List every user",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(userRowSchema))
    .query(async ({ ctx }) => {
      const [users, memberships] = await Promise.all([
        ctx.db.query.user.findMany({
          orderBy: (u, { asc }) => asc(u.name),
        }),
        ctx.db
          .select({ count: count(), userId: member.userId })
          .from(member)
          .groupBy(member.userId),
      ])

      return users.map((u) => ({
        banExpires: u.banExpires,
        banned: !!u.banned,
        banReason: u.banReason,
        createdAt: u.createdAt,
        email: u.email,
        id: u.id,
        image: u.image,
        isAdmin: isPlatformAdmin(u.role),
        name: u.name,
        organizationCount:
          memberships.find((m) => m.userId === u.id)?.count ?? 0,
        role: u.role,
      }))
    }),

  revokeSessions: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/user/{id}/revoke-sessions",
          summary:
            "Sign a user out of every device (for yourself: every other device)",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      requireSessionAuth(ctx.viaApiKey)

      const target = await ctx.db.query.user.findFirst({
        where: (u, { eq }) => eq(u.id, input.id),
      })
      if (!target) notFound("User")

      // Signing yourself out from here keeps the session you're using.
      const exceptCurrent = target.id === ctx.session.user.id
      if (exceptCurrent) {
        await callAuth(auth.api.revokeOtherSessions({ headers: ctx.headers }))
      } else {
        await callAuth(
          auth.api.revokeUserSessions({
            body: { userId: target.id },
            headers: ctx.headers,
          }),
        )
      }

      await logActivity(ctx.db, "user_sessions_revoked", {
        ...adminActor(ctx),
        metadata: { exceptCurrent, name: target.name },
        referenceId: target.id,
        referenceType: "user",
      })

      return { id: target.id }
    }),

  setRole: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/user/{id}/role",
          summary: "Make a user a platform admin, or a regular user",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string(), role: platformRoleSchema }))
    .output(z.object({ id: z.string(), role: platformRoleSchema }))
    .mutation(async ({ ctx, input }) => {
      requireSessionAuth(ctx.viaApiKey)

      const target = await ctx.db.query.user.findFirst({
        where: (u, { eq }) => eq(u.id, input.id),
      })
      if (!target) notFound("User")

      const from = isPlatformAdmin(target.role) ? "admin" : "user"
      if (from === input.role) return { id: target.id, role: input.role }

      if (input.role === "user") {
        if (target.id === ctx.session.user.id) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "You can't remove your own admin role",
          })
        }
        const admins = await ctx.db.$count(
          userTable,
          like(userTable.role, "%admin%"),
        )
        if (admins <= 1) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "The platform needs at least one admin",
          })
        }
      }

      await callAuth(
        auth.api.setRole({
          body: { role: input.role, userId: target.id },
          headers: ctx.headers,
        }),
      )

      await logActivity(ctx.db, "user_role_changed", {
        ...adminActor(ctx),
        metadata: { from, name: target.name, to: input.role },
        referenceId: target.id,
        referenceType: "user",
      })

      return { id: target.id, role: input.role }
    }),

  unban: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/user/{id}/unban",
          summary: "Lift a user's ban",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      requireSessionAuth(ctx.viaApiKey)

      const target = await ctx.db.query.user.findFirst({
        where: (u, { eq }) => eq(u.id, input.id),
      })
      if (!target) notFound("User")

      await callAuth(
        auth.api.unbanUser({
          body: { userId: target.id },
          headers: ctx.headers,
        }),
      )

      await logActivity(ctx.db, "user_unbanned", {
        ...adminActor(ctx),
        metadata: { name: target.name },
        referenceId: target.id,
        referenceType: "user",
      })

      return { id: target.id }
    }),
})
