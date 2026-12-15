import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError, initTRPC } from "@trpc/server"
import superjson from "superjson"
import * as z from "zod"
import { ZodError } from "zod"

import { getApiKeyFromHeaders } from "@/modules/api-keys/queries/api-key"
import { auth } from "@/server/auth"
import { resolveActiveOrganizationId } from "@/server/auth/organization"
import { db } from "@/server/db"

export async function createTRPCContext(opts: { headers: Headers }) {
  const session = await auth.api.getSession({
    headers: opts.headers,
  })

  return {
    db,
    session,
    ...opts,
  }
}

const t = initTRPC.context<typeof createTRPCContext>().create({
  errorFormatter({ error, shape }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? z.treeifyError(error.cause) : null,
      },
    }
  },
  transformer: superjson,
})

export const createTRPCRouter = t.router
export const createCallerFactory = t.createCallerFactory

const timingMiddleware = t.middleware(async ({ next, path }) => {
  const start = Date.now()

  // Simulated latency for local development only; tRPC's isDev is also true
  // under Vitest (NODE_ENV=test), where it would only slow the suite down.
  if (t._config.isDev && process.env.NODE_ENV !== "test") {
    const waitMS = Math.floor(Math.random() * 400) + 100
    await new Promise((resolve) => setTimeout(resolve, waitMS))
  }

  const result = await next()

  const end = Date.now()
  console.info(`[tRPC] ${path} took ${end - start}ms to execute`)

  return result
})

const authMiddleware = t.middleware(async ({ ctx, next }) => {
  // A valid API key wins over any session: the request acts as the key's
  // creator, inside the key's organization, with that user's current
  // permissions. Keys whose creator left the organization do not verify at all.
  const { apiKey } = await getApiKeyFromHeaders(ctx.headers, false)

  if (apiKey) {
    const creator = await ctx.db.query.user.findFirst({
      where: (u, { eq }) => eq(u.id, apiKey.creatorUserId),
    })

    if (!creator || creator.banned) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
      })
    }

    const now = new Date()
    const session = {
      session: {
        activeOrganizationId: apiKey.referenceId,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        id: `api-key:${apiKey.id}`,
        ipAddress: null,
        token: "",
        updatedAt: now,
        userAgent: null,
        userId: creator.id,
      },
      user: creator,
    } as unknown as NonNullable<typeof ctx.session>

    return next({
      ctx: {
        organizationId: apiKey.referenceId,
        session,
        viaApiKey: true,
      },
    })
  }

  if (!ctx.session?.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
    })
  }

  const organizationId =
    (await resolveActiveOrganizationId(
      ctx.session.user.id,
      ctx.session.session.activeOrganizationId,
    )) ?? ctx.session.session.activeOrganizationId

  return next({
    ctx: {
      organizationId,
      session: { ...ctx.session, user: ctx.session.user },
      viaApiKey: false,
    },
  })
})

export const publicProcedure = t.procedure.use(timingMiddleware)

export const protectedProcedure = t.procedure
  .use(timingMiddleware)
  .use(authMiddleware)
  .meta(
    toTRPCMeta(
      openapi({
        spec: (current) => ({ ...current, security: [{ apiKey: [] }] }),
      }),
    ),
  )

function isPlatformAdmin(role: string | null | undefined) {
  return !!role?.split(",").some((r) => r.trim() === "admin")
}

export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.viaApiKey) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "API keys cannot use the admin area",
    })
  }
  if (!isPlatformAdmin(ctx.session.user.role)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Platform admin access required",
    })
  }
  return next()
})
