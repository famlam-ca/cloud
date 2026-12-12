import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, asc, desc, eq, gt, ilike, or, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { APP_NAME } from "@/constants/app"
import type { activityUserSchema } from "@/modules/activity/schemas/activity"
import { logActivity } from "@/modules/activity/services/activity"
import {
  createNotification,
  resolveInvitationNotification,
} from "@/modules/notifications/services/notification"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import type { db } from "@/server/db"
import {
  invitation as invitationTable,
  member as organizationMemberTable,
  organization as organizationTable,
  user as userTable,
} from "@/server/db/schema"
import { assertCan } from "@/server/permissions/guard"
import { parseMemberRoles } from "@/server/permissions/load"
import { SYSTEM_ROLE_LABELS } from "@/server/permissions/roles"

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

const BASE_ROLES = ["owner", "admin", "member"] as const
type BaseRole = (typeof BASE_ROLES)[number]

const pendingInvitationSchema = z.object({
  createdAt: z.date(),
  email: z.string(),
  expiresAt: z.date(),
  id: z.string(),
  inviterName: z.string().nullable(),
  role: z.string(),
})

const inviteeSuggestionSchema = z.object({
  email: z.string(),
  id: z.string(),
  image: z.string().nullable(),
  name: z.string(),
})

const SUGGESTION_LIMIT = 8

/** Escapes `%`, `_` and `\` so user input matches literally in LIKE. */
function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

const myInvitationSchema = z.object({
  expiresAt: z.date(),
  id: z.string(),
  inviterName: z.string().nullable(),
  organizationName: z.string(),
  role: z.string(),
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

function roleLabel(role: string | null) {
  const key = (role ?? "member") as BaseRole
  return SYSTEM_ROLE_LABELS[key] ?? role ?? "User"
}

const notFound = () =>
  new TRPCError({
    code: "NOT_FOUND",
    message: "Invitation not found",
  })

export const invitationRouter = createTRPCRouter({
  accept: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/invitation/{id}/accept",
          summary: "Accept an invitation and join the organization",
          tags: ["Invitations"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ organizationId: z.string(), slug: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const found = await findOwnPending(ctx, input.id)

      await ctx.db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: organizationMemberTable.id })
          .from(organizationMemberTable)
          .where(
            and(
              eq(organizationMemberTable.organizationId, found.organizationId),
              eq(organizationMemberTable.userId, ctx.session.session.userId),
            ),
          )

        if (!existing) {
          await tx.insert(organizationMemberTable).values({
            id: randomUUID(),
            organizationId: found.organizationId,
            role: found.role ?? "member",
            userId: ctx.session.session.userId,
          })
        }

        await tx
          .update(invitationTable)
          .set({ status: "accepted" })
          .where(eq(invitationTable.id, found.id))
      })

      await resolveInvitationNotification(ctx.db, found.id)

      await logActivity(ctx.db, "invitation_accepted", {
        ...actor(ctx),
        metadata: {
          role: roleLabel(found.role),
        },
        organizationId: found.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return {
        organizationId: found.organizationId,
        slug: found.slug,
      }
    }),

  cancel: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/invitation/{id}/cancel",
          summary: "Cancel a pending invitation",
          tags: ["Invitations"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:invite",
        userId: ctx.session.session.userId,
      })

      const [cancelled] = await ctx.db
        .update(invitationTable)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(invitationTable.id, input.id),
            eq(invitationTable.organizationId, ctx.organizationId),
            eq(invitationTable.status, "pending"),
          ),
        )
        .returning({ email: invitationTable.email })

      if (!cancelled) throw notFound()

      await resolveInvitationNotification(ctx.db, input.id)

      await logActivity(ctx.db, "invitation_cancelled", {
        ...actor(ctx),
        metadata: { email: cancelled.email },
        organizationId: ctx.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  decline: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/invitation/{id}/decline",
          summary: "Decline an invitation",
          tags: ["Invitations"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const found = await findOwnPending(ctx, input.id)

      await ctx.db
        .update(invitationTable)
        .set({ status: "rejected" })
        .where(eq(invitationTable.id, found.id))

      await resolveInvitationNotification(ctx.db, found.id)

      await logActivity(ctx.db, "invitation_declined", {
        ...actor(ctx),
        metadata: {},
        organizationId: found.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  invite: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/invitation/create",
          summary: "Invite an existing user to the organization",
          tags: ["Invitations"],
        }),
      ),
    )
    .input(
      z.object({
        email: z.email().trim(),
        role: z.enum(BASE_ROLES).default("member"),
      }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.session.userId

      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:invite",
        userId,
      })

      // Handing out admin or owner is an owner decision, same as changing
      // a member's role.
      if (input.role !== "member") {
        const [inviter] = await ctx.db
          .select({ role: organizationMemberTable.role })
          .from(organizationMemberTable)
          .where(
            and(
              eq(organizationMemberTable.organizationId, ctx.organizationId),
              eq(organizationMemberTable.userId, userId),
            ),
          )

        if (!parseMemberRoles(inviter?.role ?? "").includes("owner")) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only owners can invite someone as an admin or owner",
          })
        }
      }

      // Only people who already have an account can be invited.
      const [invitee] = await ctx.db
        .select({ email: userTable.email, id: userTable.id })
        .from(userTable)
        .where(sql`lower(${userTable.email}) = ${input.email.toLowerCase()}`)

      if (!invitee) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `No user with that email has signed in to ${APP_NAME} yet`,
        })
      }

      const [alreadyMember] = await ctx.db
        .select({ id: organizationMemberTable.id })
        .from(organizationMemberTable)
        .where(
          and(
            eq(organizationMemberTable.organizationId, ctx.organizationId),
            eq(organizationMemberTable.userId, invitee.id),
          ),
        )

      if (alreadyMember) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "That user is already a member of this organization",
        })
      }

      const [pending] = await ctx.db
        .select({ id: invitationTable.id })
        .from(invitationTable)
        .where(
          and(
            eq(invitationTable.organizationId, ctx.organizationId),
            sql`lower(${invitationTable.email}) = ${invitee.email.toLowerCase()}`,
            eq(invitationTable.status, "pending"),
            gt(invitationTable.expiresAt, new Date()),
          ),
        )

      if (pending) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "That user already has a pending invitation",
        })
      }

      const id = randomUUID()
      await ctx.db.insert(invitationTable).values({
        email: invitee.email,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        id,
        inviterId: userId,
        organizationId: ctx.organizationId,
        role: input.role,
      })

      const [organization] = await ctx.db
        .select({ name: organizationTable.name })
        .from(organizationTable)
        .where(eq(organizationTable.id, ctx.organizationId))

      await createNotification(ctx.db, "invitation", {
        body: `${ctx.session.user.name} invited you to join ${organization?.name ?? "an organization"} as ${roleLabel(input.role)}.`,
        createdBy: userId,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        href: "/u/invitations",
        metadata: { invitationId: id },
        title: "You've been invited to an organization",
        userId: invitee.id,
      })

      await logActivity(ctx.db, "invitation_sent", {
        ...actor(ctx),
        metadata: {
          email: invitee.email,
          role: roleLabel(input.role),
        },
        organizationId: ctx.organizationId,
        referenceId: invitee.id,
        referenceType: "user",
      })

      return { id }
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/invitation",
          summary: "List the org's pending invitations",
          tags: ["Invitations"],
        }),
      ),
    )
    .output(z.array(pendingInvitationSchema))
    .query(async ({ ctx }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:read",
        userId: ctx.session.session.userId,
      })

      const rows = await ctx.db
        .select({
          createdAt: invitationTable.createdAt,
          email: invitationTable.email,
          expiresAt: invitationTable.expiresAt,
          id: invitationTable.id,
          inviterName: userTable.name,
          role: invitationTable.role,
        })
        .from(invitationTable)
        .leftJoin(userTable, eq(userTable.id, invitationTable.inviterId))
        .where(
          and(
            eq(invitationTable.organizationId, ctx.organizationId),
            eq(invitationTable.status, "pending"),
            gt(invitationTable.expiresAt, new Date()),
          ),
        )
        .orderBy(desc(invitationTable.createdAt))

      return rows.map((row) => ({ ...row, role: roleLabel(row.role) }))
    }),

  mine: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/invitation/mine",
          summary: "List invitations addressed to you",
          tags: ["Invitations"],
        }),
      ),
    )
    .output(z.array(myInvitationSchema))
    .query(async ({ ctx }) => {
      const rows = await ctx.db
        .select({
          expiresAt: invitationTable.expiresAt,
          id: invitationTable.id,
          inviterName: userTable.name,
          organizationName: organizationTable.name,
          role: invitationTable.role,
        })
        .from(invitationTable)
        .innerJoin(
          organizationTable,
          eq(organizationTable.id, invitationTable.organizationId),
        )
        .leftJoin(userTable, eq(userTable.id, invitationTable.inviterId))
        .where(
          and(
            sql`lower(${invitationTable.email}) = ${ctx.session.user.email?.toLowerCase()}`,
            eq(invitationTable.status, "pending"),
            gt(invitationTable.expiresAt, new Date()),
          ),
        )
        .orderBy(desc(invitationTable.createdAt))

      return rows.map((row) => ({ ...row, role: roleLabel(row.role) }))
    }),

  searchUsers: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/invitation/search-users",
          summary:
            "Suggest existing users to invite by name or email, excluding members and pending invitees",
          tags: ["Invitations"],
        }),
      ),
    )
    .input(z.object({ query: z.string().trim().min(2).max(100) }))
    .output(z.array(inviteeSuggestionSchema))
    .query(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:invite",
        userId: ctx.session.session.userId,
      })

      const query = input.query.toLowerCase()
      const contains = `%${escapeLike(query)}%`
      const startsWith = `${escapeLike(query)}%`

      return ctx.db
        .select({
          email: userTable.email,
          id: userTable.id,
          image: userTable.image,
          name: userTable.name,
        })
        .from(userTable)
        .where(
          and(
            or(
              ilike(userTable.email, contains),
              ilike(userTable.name, contains),
            ),
            sql`${userTable.banned} is not true`,
            sql`not exists (
              select 1 from ${organizationMemberTable}
              where ${organizationMemberTable.organizationId} = ${ctx.organizationId}
                and ${organizationMemberTable.userId} = ${userTable.id}
            )`,
            sql`not exists (
              select 1 from ${invitationTable}
              where ${invitationTable.organizationId} = ${ctx.organizationId}
                and lower(${invitationTable.email}) = lower(${userTable.email})
                and ${invitationTable.status} = 'pending'
                and ${invitationTable.expiresAt} > now()
            )`,
          ),
        )
        .orderBy(
          sql`lower(${userTable.email}) = ${query} desc`,
          sql`(lower(${userTable.email}) like ${startsWith} or lower(${userTable.name}) like ${startsWith}) desc`,
          asc(userTable.name),
        )
        .limit(SUGGESTION_LIMIT)
    }),
})

/** A pending, unexpired invitation addressed to the signed-in user. */
async function findOwnPending(
  ctx: {
    db: typeof db
    session: { user: { email: string } }
  },
  id: string,
) {
  const [row] = await ctx.db
    .select({
      id: invitationTable.id,
      organizationId: invitationTable.organizationId,
      role: invitationTable.role,
      slug: organizationTable.slug,
    })
    .from(invitationTable)
    .innerJoin(
      organizationTable,
      eq(organizationTable.id, invitationTable.organizationId),
    )
    .where(
      and(
        eq(invitationTable.id, id),
        sql`lower(${invitationTable.email}) = ${ctx.session.user.email?.toLowerCase()}`,
        eq(invitationTable.status, "pending"),
        gt(invitationTable.expiresAt, new Date()),
      ),
    )

  if (!row) throw notFound()

  return row
}
