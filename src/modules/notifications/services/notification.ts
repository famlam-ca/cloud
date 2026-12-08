import { and, eq, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import type * as z from "zod"

import type {
  NotificationSeverity,
  NotificationType,
} from "@/modules/notifications/schemas/notification"
import { notificationRegistry } from "@/modules/notifications/schemas/notification"
import { notificationTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

export async function createNotification<T extends NotificationType>(
  db: DB,
  type: T,
  data: {
    body?: string | null
    createdBy?: string | null
    expiresAt?: Date | null
    href?: string | null
    metadata: z.infer<(typeof notificationRegistry)[T]["metadataSchema"]>
    severity?: NotificationSeverity
    title: string
    /** Recipient. Omit to broadcast to every user. */
    userId?: string | null
  },
) {
  const parsed = notificationRegistry[type].metadataSchema.parse(data.metadata)

  await db.insert(notificationTable).values({
    ...data,
    id: randomUUID(),
    metadata: parsed,
    type,
  })
}

/**
 * Expires the invitation notification once the invitation is no longer
 * actionable (accepted, declined or cancelled).
 */
export async function resolveInvitationNotification(
  db: DB,
  invitationId: string,
) {
  await db
    .update(notificationTable)
    .set({ expiresAt: new Date() })
    .where(
      and(
        eq(notificationTable.type, "invitation"),
        sql`${notificationTable.metadata}->>'invitationId' = ${invitationId}`,
      ),
    )
}
