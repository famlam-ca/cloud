import { TRPCError } from "@trpc/server"
import { eq, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import type { UserActivityActor } from "@/modules/activity/services/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import type { FirewallRuleFields } from "@/modules/instances/schemas/firewall-rule"
import type { NewFirewallRuleFields } from "@/modules/instances/services/firewall-rule"
import {
  assertCompleteOrder,
  pickRuleFields,
} from "@/modules/instances/services/firewall-rule"
import { addSecurityGroupSyncJob } from "@/modules/security-groups/queues/security-group-sync-queue"
import type {
  SecurityGroup,
  SecurityGroupRule,
} from "@/modules/security-groups/schemas/security-group"
import { securityGroupRuleTable, securityGroupTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

async function markPending(tx: Pick<DB, "update">, groupId: string) {
  await tx
    .update(securityGroupTable)
    .set({ syncStatus: "pending" })
    .where(eq(securityGroupTable.id, groupId))
}

async function queueGroupSync(group: SecurityGroup) {
  const { jobId } = await addSecurityGroupSyncJob({
    organizationId: group.organizationId,
    pveName: group.pveName,
    securityGroupId: group.id,
  })

  if (!jobId) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Security group sync job could not be created",
    })
  }

  return jobId
}

function assertValidSource(
  sourceType: FirewallRuleFields["sourceType"],
  sourceCidr: string | null | undefined,
) {
  const error = validateSourcePair(sourceType, sourceCidr)
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error })
}

export async function createSecurityGroupRule(
  db: DB,
  input: {
    actor: UserActivityActor
    fields: NewFirewallRuleFields
    group: SecurityGroup
    priority?: number
  },
) {
  const { actor, fields, group } = input
  assertValidSource(fields.sourceType, fields.sourceCidr)

  const id = randomUUID()

  await db.transaction(async (tx) => {
    await markPending(tx, group.id)

    let priority = input.priority
    if (priority === undefined) {
      const [row] = await tx
        .select({
          maxPriority: sql<number>`coalesce(max(${securityGroupRuleTable.priority}), 0)`,
        })
        .from(securityGroupRuleTable)
        .where(eq(securityGroupRuleTable.securityGroupId, group.id))
      priority = (row?.maxPriority ?? 0) + FIREWALL_RULE_PRIORITY_STEP
    }

    await tx.insert(securityGroupRuleTable).values({
      action: fields.action,
      comment: fields.comment ?? null,
      enabled: fields.enabled ?? true,
      id,
      portRange: fields.portRange ?? null,
      priority,
      protocol: fields.protocol,
      securityGroupId: group.id,
      sourceCidr: fields.sourceCidr ?? null,
      sourceType: fields.sourceType,
    })
  })

  const jobId = await queueGroupSync(group)

  await logActivity(db, "security_group_rule_created", {
    ...actor,
    metadata: { name: group.name },
    organizationId: group.organizationId,
    referenceId: group.id,
    referenceType: "security_group",
  })

  return { id, jobId }
}

export async function updateSecurityGroupRule(
  db: DB,
  input: {
    actor: UserActivityActor
    group: SecurityGroup
    patch: Partial<FirewallRuleFields>
    rule: SecurityGroupRule
  },
) {
  const { actor, group, rule } = input
  const patch = pickRuleFields(input.patch)

  assertValidSource(
    patch.sourceType ?? rule.sourceType,
    patch.sourceCidr !== undefined ? patch.sourceCidr : rule.sourceCidr,
  )

  const updated = await db.transaction(async (tx) => {
    await markPending(tx, group.id)
    const [row] = await tx
      .update(securityGroupRuleTable)
      .set(patch)
      .where(eq(securityGroupRuleTable.id, rule.id))
      .returning()
    return row
  })

  if (!updated) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Rule not found" })
  }

  const jobId = await queueGroupSync(group)

  await logActivity(db, "security_group_rule_updated", {
    ...actor,
    metadata: { after: updated, before: rule, name: group.name },
    organizationId: group.organizationId,
    referenceId: group.id,
    referenceType: "security_group",
  })

  return { jobId, rule: updated }
}

export async function deleteSecurityGroupRule(
  db: DB,
  input: {
    actor: UserActivityActor
    group: SecurityGroup
    rule: SecurityGroupRule
  },
) {
  const { actor, group, rule } = input

  await db.transaction(async (tx) => {
    await markPending(tx, group.id)
    await tx
      .delete(securityGroupRuleTable)
      .where(eq(securityGroupRuleTable.id, rule.id))
  })

  const jobId = await queueGroupSync(group)

  await logActivity(db, "security_group_rule_deleted", {
    ...actor,
    metadata: { name: group.name },
    organizationId: group.organizationId,
    referenceId: group.id,
    referenceType: "security_group",
  })

  return { id: rule.id, jobId }
}

export async function reorderSecurityGroupRules(
  db: DB,
  input: {
    actor: UserActivityActor
    group: SecurityGroup
    orderedRuleIds: string[]
  },
) {
  const { actor, group, orderedRuleIds } = input

  const rules = await db.query.securityGroupRuleTable.findMany({
    columns: { id: true },
    where: (r, { eq }) => eq(r.securityGroupId, group.id),
  })
  assertCompleteOrder(
    orderedRuleIds,
    rules.map((r) => r.id),
  )

  await db.transaction(async (tx) => {
    await markPending(tx, group.id)

    // Two passes so the unique (group, priority) index never sees a
    // duplicate: first to negative placeholders, then to final values.
    for (const [idx, id] of orderedRuleIds.entries()) {
      await tx
        .update(securityGroupRuleTable)
        .set({ priority: -(idx + 1) })
        .where(eq(securityGroupRuleTable.id, id))
    }
    for (const [idx, id] of orderedRuleIds.entries()) {
      await tx
        .update(securityGroupRuleTable)
        .set({ priority: (idx + 1) * FIREWALL_RULE_PRIORITY_STEP })
        .where(eq(securityGroupRuleTable.id, id))
    }
  })

  const jobId = await queueGroupSync(group)

  await logActivity(db, "security_group_rules_reordered", {
    ...actor,
    metadata: { name: group.name, ruleIds: orderedRuleIds },
    organizationId: group.organizationId,
    referenceId: group.id,
    referenceType: "security_group",
  })

  return { id: group.id, jobId }
}
