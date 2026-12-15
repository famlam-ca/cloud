import { TRPCError } from "@trpc/server"
import { and, eq, inArray, isNotNull } from "drizzle-orm"

import type { UserActivityActor } from "@/modules/activity/services/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { listAttachedInstances } from "@/modules/security-groups/queries/security-group"
import { addSecurityGroupSyncJob } from "@/modules/security-groups/queues/security-group-sync-queue"
import type { SecurityGroup } from "@/modules/security-groups/schemas/security-group"
import {
  instanceSecurityGroupTable,
  instanceTable,
  securityGroupTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { isForeignKeyViolationError } from "@/server/db/utils"

function stillAttachedMessage(visible: string[], hiddenCount: number) {
  const names = [...visible]
  if (hiddenCount > 0) {
    names.push(`${hiddenCount} other instance${hiddenCount === 1 ? "" : "s"}`)
  }
  return `Detach this security group from ${names.join(", ")} before deleting it.`
}

export async function deleteSecurityGroup(
  db: DB,
  input: {
    actor: UserActivityActor
    canSeeInstance?: (instanceId: string) => boolean
    group: SecurityGroup
  },
) {
  const { actor, canSeeInstance = () => true, group } = input

  const attached = await listAttachedInstances(db, group.id)
  if (attached.length > 0) {
    const visible = attached
      .filter((i) => canSeeInstance(i.id))
      .map((i) => i.hostname)
    throw new TRPCError({
      code: "CONFLICT",
      message: stillAttachedMessage(visible, attached.length - visible.length),
    })
  }

  try {
    await db.transaction(async (tx) => {
      const deletedInstances = tx
        .select({ id: instanceTable.id })
        .from(instanceTable)
        .where(isNotNull(instanceTable.deletedAt))
      await tx
        .delete(instanceSecurityGroupTable)
        .where(
          and(
            eq(instanceSecurityGroupTable.securityGroupId, group.id),
            inArray(instanceSecurityGroupTable.instanceId, deletedInstances),
          ),
        )
      await tx
        .delete(securityGroupTable)
        .where(eq(securityGroupTable.id, group.id))
    })
  } catch (error) {
    if (
      isForeignKeyViolationError(
        error,
        "instance_security_group_security_group_fk",
      )
    ) {
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "This security group was just attached to an instance. Detach it before deleting it.",
      })
    }
    throw error
  }

  await addSecurityGroupSyncJob({
    organizationId: group.organizationId,
    pveName: group.pveName,
    securityGroupId: group.id,
  })

  await logActivity(db, "security_group_deleted", {
    ...actor,
    metadata: { name: group.name },
    organizationId: group.organizationId,
    referenceId: group.id,
    referenceType: "security_group",
  })

  return { id: group.id }
}
