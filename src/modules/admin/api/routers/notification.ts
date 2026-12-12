import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { count, desc, eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { notificationRegistry } from "@/modules/notifications/schemas/notification"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  notificationReadTable,
  notificationSeverityEnum,
  notificationTable,
  user,
} from "@/server/db/schema"

import { adminActor, notFound } from "../../helpers"

/** User notifications (e.g. invitations) are created by the system, so they are not composable here. */
export const composableNotificationTypes = [
  "announcement",
  "maintenance",
  "release",
  "security",
] as const

const notificationInputSchema = z.object({
  body: z.string().trim().max(2000).nullish(),
  endsAt: z.date().nullish(),
  expiresAt: z.date().nullish(),
  href: z.string().trim().max(500).nullish(),
  publishedAt: z.date().nullish(),
  severity: z.enum(notificationSeverityEnum.enumValues),
  startsAt: z.date().nullish(),
  title: z.string().trim().min(1).max(120),
  type: z.enum(composableNotificationTypes),
  /** Recipient; omit to broadcast to everyone. */
  userId: z.string().nullish(),
})

function metadataFor(input: z.infer<typeof notificationInputSchema>) {
  switch (input.type) {
    case "maintenance":
      return {
        endsAt: input.endsAt ?? undefined,
        startsAt: input.startsAt ?? undefined,
      }
    case "release":
    case "security":
      return { title: input.title }
    default:
      return {}
  }
}

const adminNotificationSchema = z.object({
  body: z.string().nullable(),
  createdAt: z.date(),
  createdBy: z.object({ id: z.string(), name: z.string() }).nullable(),
  expiresAt: z.date().nullable(),
  href: z.string().nullable(),
  id: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  publishedAt: z.date(),
  readCount: z.number(),
  recipient: z
    .object({ email: z.string(), id: z.string(), name: z.string() })
    .nullable(),
  severity: z.enum(notificationSeverityEnum.enumValues),
  title: z.string(),
  type: z.string(),
})

export const adminNotificationRouter = createTRPCRouter({
  create: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/notification",
          summary: "Publish a notification to everyone or one user",
          tags: ["Admin"],
        }),
      ),
    )
    .input(notificationInputSchema)
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const id = randomUUID()

      await ctx.db.insert(notificationTable).values({
        body: input.body || null,
        createdBy: ctx.session.user.id,
        expiresAt: input.expiresAt ?? null,
        href: input.href || null,
        id,
        metadata: metadataFor(input),
        publishedAt: input.publishedAt ?? new Date(),
        severity: input.severity,
        title: input.title,
        type: input.type,
        userId: input.userId ?? null,
      })

      await logActivity(ctx.db, "notification_published", {
        ...adminActor(ctx),
        metadata: { title: input.title },
        referenceId: id,
        referenceType: "platform",
      })

      return { id }
    }),

  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/notification/{id}",
          summary: "Delete a notification and its read receipts",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.uuid() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [deleted] = await ctx.db
        .delete(notificationTable)
        .where(eq(notificationTable.id, input.id))
        .returning()
      if (!deleted) notFound("Notification")

      await logActivity(ctx.db, "notification_deleted", {
        ...adminActor(ctx),
        metadata: { title: deleted.title },
        referenceId: deleted.id,
        referenceType: "platform",
      })

      return { id: deleted.id }
    }),

  expire: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/notification/{id}/expire",
          summary: "Hide a notification from everyone right away",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.uuid() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [expired] = await ctx.db
        .update(notificationTable)
        .set({ expiresAt: new Date() })
        .where(eq(notificationTable.id, input.id))
        .returning()
      if (!expired) notFound("Notification")

      await logActivity(ctx.db, "notification_expired", {
        ...adminActor(ctx),
        metadata: { title: expired.title },
        referenceId: expired.id,
        referenceType: "platform",
      })

      return { id: expired.id }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/notification/list",
          summary: "List every notification, including expired ones",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(adminNotificationSchema))
    .query(async ({ ctx }) => {
      const [notifications, reads, users] = await Promise.all([
        ctx.db
          .select()
          .from(notificationTable)
          .orderBy(desc(notificationTable.publishedAt))
          .limit(500),
        ctx.db
          .select({
            count: count(),
            id: notificationReadTable.notificationId,
          })
          .from(notificationReadTable)
          .groupBy(notificationReadTable.notificationId),
        ctx.db
          .select({ email: user.email, id: user.id, name: user.name })
          .from(user),
      ])

      const userById = new Map(users.map((u) => [u.id, u]))

      return notifications.map((n) => {
        const creator = n.createdBy ? userById.get(n.createdBy) : undefined
        return {
          body: n.body,
          createdAt: n.createdAt,
          createdBy: creator ? { id: creator.id, name: creator.name } : null,
          expiresAt: n.expiresAt,
          href: n.href,
          id: n.id,
          metadata: n.metadata ?? null,
          publishedAt: n.publishedAt,
          readCount: reads.find((r) => r.id === n.id)?.count ?? 0,
          recipient: n.userId ? (userById.get(n.userId) ?? null) : null,
          severity: n.severity,
          title: n.title,
          type: n.type,
        }
      })
    }),

  update: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/admin/notification/{id}",
          summary: "Edit a notification",
          tags: ["Admin"],
        }),
      ),
    )
    .input(notificationInputSchema.extend({ id: z.uuid() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.query.notificationTable.findFirst({
        where: (n, { eq }) => eq(n.id, input.id),
      })
      if (!existing) notFound("Notification")
      if (notificationRegistry[existing.type]?.source !== "platform") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "User notifications are managed by the system",
        })
      }

      await ctx.db
        .update(notificationTable)
        .set({
          body: input.body || null,
          expiresAt: input.expiresAt ?? null,
          href: input.href || null,
          metadata: metadataFor(input),
          publishedAt: input.publishedAt ?? existing.publishedAt,
          severity: input.severity,
          title: input.title,
          type: input.type,
          userId: input.userId ?? null,
        })
        .where(eq(notificationTable.id, input.id))

      await logActivity(ctx.db, "notification_updated", {
        ...adminActor(ctx),
        metadata: { title: input.title },
        referenceId: input.id,
        referenceType: "platform",
      })

      return { id: input.id }
    }),
})
