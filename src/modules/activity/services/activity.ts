import { randomUUID } from "node:crypto"
import type * as z from "zod"

import type {
  ActivityType,
  InsertActivity,
  activityUserSchema,
} from "@/modules/activity/schemas/activity"
import { activityRegistry } from "@/modules/activity/schemas/activity"
import { activityTable } from "@/server/db/schema"
import type { DBExecutor } from "@/server/db/utils"

type ActorFields =
  | {
      actorId: string
      actorSnapshot: z.infer<typeof activityUserSchema>
      actorType: "user"
    }
  | {
      actorId?: null
      actorSnapshot?: null
      actorType: "system" | "external"
    }

export type UserActivityActor = Extract<ActorFields, { actorType: "user" }> & {
  channel: "api"
}

export async function logActivity<T extends ActivityType>(
  db: DBExecutor,
  type: T,
  data: Omit<
    InsertActivity,
    "id" | "type" | "actorType" | "actorId" | "actorSnapshot"
  > &
    ActorFields & {
      metadata: z.infer<(typeof activityRegistry)[T]["metadataSchema"]>
    },
) {
  const parsed = activityRegistry[type].metadataSchema.parse(data.metadata)

  await db.insert(activityTable).values({
    id: randomUUID(),
    ...data,
    metadata: parsed,
    type,
  })
}
