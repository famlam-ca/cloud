import { TRPCError } from "@trpc/server"

import { db } from "@/server/db"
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
