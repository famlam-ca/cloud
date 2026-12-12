import { TRPCError } from "@trpc/server"
import { asc, eq } from "drizzle-orm"

import type { AttachedSecurityGroupRef } from "@/modules/instances/helpers/firewall-order"
import { db } from "@/server/db"
import {
  instanceSecurityGroupTable,
  securityGroupTable,
} from "@/server/db/schema"
import { assertCan } from "@/server/permissions/guard"
import type { PermissionKey } from "@/server/permissions/registry"

export async function getOrgFirewallRuleOrThrow(
  ruleId: string,
  organizationId: string,
  userId: string,
  permission: PermissionKey,
) {
  const rule = await db.query.instanceFirewallRuleTable.findFirst({
    where: (r, { eq }) => eq(r.id, ruleId),
  })

  if (!rule) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Firewall rule not found",
    })
  }

  await assertCan({
    instanceId: rule.instanceId,
    notFoundMessage: "Firewall rule not found",
    organizationId,
    permission,
    userId,
  })

  return rule
}

/** Security groups attached to an instance, in the order they were attached. */
export async function listAttachedSecurityGroupRefs(
  instanceId: string,
): Promise<AttachedSecurityGroupRef[]> {
  return db
    .select({
      pveName: securityGroupTable.pveName,
      securityGroupId: securityGroupTable.id,
    })
    .from(instanceSecurityGroupTable)
    .innerJoin(
      securityGroupTable,
      eq(securityGroupTable.id, instanceSecurityGroupTable.securityGroupId),
    )
    .where(eq(instanceSecurityGroupTable.instanceId, instanceId))
    .orderBy(
      asc(instanceSecurityGroupTable.createdAt),
      asc(instanceSecurityGroupTable.securityGroupId),
    )
}
