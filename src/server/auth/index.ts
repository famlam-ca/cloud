import { apiKey } from "@better-auth/api-key"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { nextCookies } from "better-auth/next-js"
import { admin, genericOAuth, organization } from "better-auth/plugins"
import { and, eq, isNotNull } from "drizzle-orm"

import { APP_NAME } from "@/constants/app"
import {
  GLOBAL_API_KEY_CONFIG_ID,
  GLOBAL_API_KEY_HEADERS,
  GLOBAL_API_KEY_PREFIX,
} from "@/constants/auth"
import { env } from "@/env"
import { getRedisClient } from "@/lib/redis"
import { getInitialOrganizationSlug } from "@/lib/slugify"
import { logActivity } from "@/modules/activity/services/activity"
import { db } from "@/server/db"
import { apikey, instanceTable, user as userTable } from "@/server/db/schema"

import { ac, adminRole, memberRole, ownerRole } from "./ac"
import { resolveActiveOrganizationId } from "./organization"

const incrementScript = `
local value = redis.call("INCR", KEYS[1])
if value == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return value
`

export const auth = betterAuth({
  account: { encryptOAuthTokens: true },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
      trustedProxies:
        env.TRUSTED_PROXIES?.split(",")
          .map((s) => s.trim())
          .filter(Boolean) ?? [],
    },
  },
  appName: APP_NAME,
  baseURL: env.NEXT_PUBLIC_URL,
  database: drizzleAdapter(db, { provider: "pg" }),
  databaseHooks: {
    session: {
      create: {
        async before(session) {
          const orgId = await resolveActiveOrganizationId(session.userId)
          return {
            data: { ...session, activeOrganizationId: orgId },
          }
        },
      },
    },
    user: {
      create: {
        async after(user) {
          try {
            const userCount = await db.$count(userTable)
            const isFirstUser = userCount === 1

            const safeSlug = getInitialOrganizationSlug(user)

            const org = await auth.api.createOrganization({
              body: {
                name: `${user.name}'s Organization`,
                slug: safeSlug,
                userId: user.id,
              },
            })

            await db
              .update(userTable)
              .set({
                defaultOrganizationId: org.id,
                ...(isFirstUser && { role: "admin" }),
              })
              .where(eq(userTable.id, user.id))
          } catch (error) {
            console.error(
              `Post-registration workspace setup failed for user ${user.id}:`,
              error,
            )
            throw new Error(
              "Failed to initialize user organization environment.",
            )
          }
        },
      },
    },
  },
  disabledPaths: [
    "/api-key/create",
    "/api-key/delete",
    "/api-key/get",
    "/api-key/list",
    "/api-key/update",
    "/organization/accept-invitation",
    "/organization/cancel-invitation",
    "/organization/delete",
    "/organization/get-invitation",
    "/organization/invite-member",
    "/organization/list-invitations",
    "/organization/list-user-invitations",
    "/organization/reject-invitation",
    "/organization/remove-member",
    "/organization/update",
    "/organization/update-member-role",
  ],
  emailAndPassword: { enabled: false },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path.startsWith("/callback")) {
        const newSession = ctx.context.newSession
        if (newSession) {
          await logActivity(db, "user_logged_in", {
            actorId: newSession.user.id,
            actorSnapshot: newSession.user,
            actorType: "user",
            channel: "api",
            metadata: {
              ipAddress: newSession.session.ipAddress ?? null,
              userAgent: newSession.session.userAgent ?? null,
            },
            organizationId: newSession.session.activeOrganizationId ?? null,
            referenceId: newSession.user.id,
            referenceType: "user",
          })
        }
      }
    }),
  },
  plugins: [
    admin(),
    genericOAuth({
      config: [
        {
          clientId: env.OAUTH_CLIENT_ID,
          clientSecret: env.OAUTH_CLIENT_SECRET,
          discoveryUrl: env.OAUTH_DISCOVERY_URL,
          mapProfileToUser(profile) {
            return {
              image:
                typeof profile.picture === "string"
                  ? profile.picture
                  : undefined,
            }
          },
          overrideUserInfo: true,
          providerId: env.NEXT_PUBLIC_OAUTH_PROVIDER_ID,
          scopes: ["openid", "email", "profile"],
        },
      ],
    }),
    organization({
      ac,
      organizationHooks: {
        async afterDeleteOrganization({ organization }) {
          await db.delete(apikey).where(eq(apikey.referenceId, organization.id))
        },
        async beforeDeleteOrganization({ organization }) {
          const live = await db.query.instanceTable.findFirst({
            columns: { id: true },
            where: (i, { and, eq, isNull }) =>
              and(eq(i.organizationId, organization.id), isNull(i.deletedAt)),
          })
          if (live) {
            throw new APIError("BAD_REQUEST", {
              message: "Delete all instances before deleting this organization",
            })
          }

          await db
            .delete(instanceTable)
            .where(
              and(
                eq(instanceTable.organizationId, organization.id),
                isNotNull(instanceTable.deletedAt),
              ),
            )
        },
      },
      roles: {
        admin: adminRole,
        member: memberRole,
        owner: ownerRole,
      },
    }),
    apiKey({
      apiKeyHeaders: GLOBAL_API_KEY_HEADERS,
      configId: GLOBAL_API_KEY_CONFIG_ID,
      defaultPrefix: GLOBAL_API_KEY_PREFIX,
      enableMetadata: true,
      fallbackToDatabase: true,
      rateLimit: {
        enabled: env.NODE_ENV === "production",
        maxRequests: 100,
        timeWindow: 1000 * 60 * 60 * 24,
      },
      references: "organization",
      storage: "secondary-storage",
    }),
    nextCookies(),
  ],
  rateLimit: { storage: "secondary-storage" },
  secondaryStorage: {
    delete: async (key) => {
      await getRedisClient().del(key)
    },
    get: async (key) => {
      return await getRedisClient().get(key)
    },
    getAndDelete: async (key) => {
      return await getRedisClient().getDel(key)
    },
    increment: async (key, ttl) => {
      const value = await getRedisClient().eval(incrementScript, {
        arguments: [String(ttl)],
        keys: [key],
      })
      return Number(value)
    },
    set: async (key, value, ttl) => {
      if (ttl) await getRedisClient().set(key, value, { EX: ttl })
      else await getRedisClient().set(key, value)
    },
  },
  secret: env.BETTER_AUTH_SECRET,
  user: {
    additionalFields: {
      defaultOrganizationId: {
        index: true,
        references: {
          field: "id",
          model: "organization",
          onDelete: "set null",
        },
        type: "string",
      },
    },
  },
})
