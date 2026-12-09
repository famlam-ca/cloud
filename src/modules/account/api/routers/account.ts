import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import * as z from "zod"

import { env } from "@/env"
import { directoryUrlFrom } from "@/modules/account/helpers/directory"
import { memberRoleLabel } from "@/modules/members/helpers/permission-meta"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"

const accountSchema = z.object({
  /** Where the user manages their profile, or null if it can't be derived. */
  directoryUrl: z.string().nullable(),
  memberships: z.array(
    z.object({
      id: z.string(),
      isDefault: z.boolean(),
      joinedAt: z.date(),
      logo: z.string().nullable(),
      name: z.string(),
      role: z.string(),
      slug: z.string(),
    }),
  ),
  signIn: z
    .object({
      linkedAt: z.date(),
      provider: z.string(),
    })
    .nullable(),
  user: z.object({
    createdAt: z.date(),
    email: z.string(),
    id: z.string(),
    image: z.string().nullable(),
    isPlatformAdmin: z.boolean(),
    name: z.string(),
  }),
})

export const accountRouter = createTRPCRouter({
  me: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/account",
          summary:
            "Get your account: directory profile, sign-in and memberships",
          tags: ["Account"],
        }),
      ),
    )
    .output(accountSchema)
    .query(async ({ ctx }) => {
      const user = await ctx.db.query.user.findFirst({
        columns: {
          createdAt: true,
          defaultOrganizationId: true,
          email: true,
          id: true,
          image: true,
          name: true,
          role: true,
        },
        where: (u, { eq }) => eq(u.id, ctx.session.session.userId),
        with: {
          accounts: {
            columns: { createdAt: true, providerId: true },
            orderBy: (a, { asc }) => asc(a.createdAt),
          },
          members: {
            columns: { createdAt: true, role: true },
            orderBy: (m, { asc }) => asc(m.createdAt),
            with: {
              organization: {
                columns: { id: true, logo: true, name: true, slug: true },
              },
            },
          },
        },
      })
      if (!user) throw new TRPCError({ code: "NOT_FOUND" })

      const account = user.accounts[0]

      return {
        directoryUrl: directoryUrlFrom(env.OAUTH_DISCOVERY_URL),
        memberships: user.members.map((m) => ({
          ...m.organization,
          isDefault: m.organization.id === user.defaultOrganizationId,
          joinedAt: m.createdAt,
          role: memberRoleLabel(m.role),
        })),
        signIn: account
          ? { linkedAt: account.createdAt, provider: account.providerId }
          : null,
        user: {
          createdAt: user.createdAt,
          email: user.email,
          id: user.id,
          image: user.image,
          isPlatformAdmin: user.role === "admin",
          name: user.name,
        },
      }
    }),
})
