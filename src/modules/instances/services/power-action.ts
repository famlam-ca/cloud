import { TRPCError } from "@trpc/server"
import { and, eq, inArray } from "drizzle-orm"

import {
  POWER_ACTION_TRANSIENT_STATUS as TRANSIENT_STATUS,
  POWER_ACTION_SOURCE_STATUSES as VALID_SOURCE_STATUS,
} from "@/modules/instances/helpers/status"
import { addPowerActionJob } from "@/modules/instances/queues/power-action-queue"
import type {
  InstancePowerActionEnum,
  InstanceStatusEnum,
} from "@/modules/instances/schemas/instance"
import { instanceTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

/**
 * Moves the instance into the action's transient status (only from a valid
 * source status, atomically) and queues the job. Rolls the status back when
 * the job ca not be queued. Callers check permissions and log the activity.
 */
export async function requestPowerAction(
  db: DB,
  instance: { id: string; status: InstanceStatusEnum },
  action: InstancePowerActionEnum,
) {
  const [updated] = await db
    .update(instanceTable)
    .set({ status: TRANSIENT_STATUS[action] })
    .where(
      and(
        eq(instanceTable.id, instance.id),
        inArray(instanceTable.status, VALID_SOURCE_STATUS[action]),
      ),
    )
    .returning()

  if (!updated) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `Cannot ${action} instance while it is ${instance.status}`,
    })
  }

  const { jobId } = await addPowerActionJob({
    action,
    instanceId: instance.id,
  })

  if (!jobId) {
    await db
      .update(instanceTable)
      .set({ status: instance.status })
      .where(eq(instanceTable.id, instance.id))

    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Power action job could not be created",
    })
  }

  return updated
}
