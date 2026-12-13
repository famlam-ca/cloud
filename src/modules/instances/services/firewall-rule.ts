import { TRPCError } from "@trpc/server"
import { eq, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import type { UserActivityActor } from "@/modules/activity/services/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import { addFirewallSyncJob } from "@/modules/instances/queues/firewall-sync-queue"
import type {
  FirewallRuleFields,
  InstanceFirewallRule,
} from "@/modules/instances/schemas/firewall-rule"
import { instanceFirewallRuleTable, instanceTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

export interface RuleInstance {
  id: string
  organizationId: string
}

export type NewFirewallRuleFields = Pick<
  FirewallRuleFields,
  "action" | "protocol" | "sourceType"
> &
  Partial<
    Pick<FirewallRuleFields, "comment" | "enabled" | "portRange" | "sourceCidr">
  >

const EDITABLE_FIELDS = [
  "action",
  "comment",
  "enabled",
  "portRange",
  "protocol",
  "sourceCidr",
  "sourceType",
] as const satisfies readonly (keyof FirewallRuleFields)[]

/**
 * Only a rule's own fields may change. Never `instanceId` or `priority`: one
 * would move the rule to an instance the caller was not checked against, the
 * other is the reorder's job.
 */
export function pickRuleFields(
  patch: Partial<FirewallRuleFields>,
): Partial<FirewallRuleFields> {
  const picked: Partial<Record<keyof FirewallRuleFields, unknown>> = {}
  for (const key of EDITABLE_FIELDS) {
    if (patch[key] !== undefined) picked[key] = patch[key]
  }
  return picked as Partial<FirewallRuleFields>
}

function assertValidSource(
  sourceType: FirewallRuleFields["sourceType"],
  sourceCidr: string | null | undefined,
) {
  const error = validateSourcePair(sourceType, sourceCidr)
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error })
}

/**
 * The full set of the instance's rule ids, each once. Anything else would
 * leave a rule behind on a placeholder priority.
 */
export function assertCompleteOrder(
  orderedRuleIds: readonly string[],
  existingIds: readonly string[],
) {
  const existing = new Set(existingIds)
  if (
    orderedRuleIds.length !== existing.size ||
    new Set(orderedRuleIds).size !== orderedRuleIds.length ||
    !orderedRuleIds.every((id) => existing.has(id))
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Ordered rule IDs must match the full set of existing rule IDs",
    })
  }
}

async function markPending(tx: Pick<DB, "update">, instanceId: string) {
  await tx
    .update(instanceTable)
    .set({ firewallSyncStatus: "pending" })
    .where(eq(instanceTable.id, instanceId))
}

async function queueSync(instanceId: string) {
  const { jobId } = await addFirewallSyncJob({ instanceId })
  if (!jobId) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Firewall sync job could not be created",
    })
  }
  return jobId
}

export async function createInstanceFirewallRule(
  db: DB,
  input: {
    actor: UserActivityActor
    fields: NewFirewallRuleFields
    instance: RuleInstance
    priority?: number
  },
) {
  const { actor, fields, instance } = input
  assertValidSource(fields.sourceType, fields.sourceCidr)

  const id = randomUUID()

  await db.transaction(async (tx) => {
    await markPending(tx, instance.id)

    let priority = input.priority
    if (priority === undefined) {
      const [row] = await tx
        .select({
          maxPriority: sql<number>`coalesce(max(${instanceFirewallRuleTable.priority}), 0)`,
        })
        .from(instanceFirewallRuleTable)
        .where(eq(instanceFirewallRuleTable.instanceId, instance.id))
      priority = (row?.maxPriority ?? 0) + FIREWALL_RULE_PRIORITY_STEP
    }

    await tx.insert(instanceFirewallRuleTable).values({
      action: fields.action,
      comment: fields.comment ?? null,
      enabled: fields.enabled,
      id,
      instanceId: instance.id,
      portRange: fields.portRange ?? null,
      priority,
      protocol: fields.protocol,
      sourceCidr: fields.sourceCidr ?? null,
      sourceType: fields.sourceType,
    })
  })

  const jobId = await queueSync(instance.id)

  await logActivity(db, "firewall_rule_created", {
    ...actor,
    metadata: {},
    organizationId: instance.organizationId,
    referenceId: instance.id,
    referenceType: "instance",
  })

  return { id, jobId }
}

export async function updateInstanceFirewallRule(
  db: DB,
  input: {
    actor: UserActivityActor
    organizationId: string
    patch: Partial<FirewallRuleFields>
    rule: InstanceFirewallRule
  },
) {
  const { actor, organizationId, rule } = input
  const patch = pickRuleFields(input.patch)

  assertValidSource(
    patch.sourceType ?? rule.sourceType,
    patch.sourceCidr !== undefined ? patch.sourceCidr : rule.sourceCidr,
  )

  const updated = await db.transaction(async (tx) => {
    await markPending(tx, rule.instanceId)
    const [row] = await tx
      .update(instanceFirewallRuleTable)
      .set(patch)
      .where(eq(instanceFirewallRuleTable.id, rule.id))
      .returning()
    return row
  })

  if (!updated) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Firewall rule not found",
    })
  }

  const jobId = await queueSync(rule.instanceId)

  await logActivity(db, "firewall_rule_updated", {
    ...actor,
    metadata: { after: updated, before: rule },
    organizationId,
    referenceId: rule.instanceId,
    referenceType: "instance",
  })

  return { jobId, rule: updated }
}

export async function deleteInstanceFirewallRule(
  db: DB,
  input: {
    actor: UserActivityActor
    organizationId: string
    rule: InstanceFirewallRule
  },
) {
  const { actor, organizationId, rule } = input

  await db.transaction(async (tx) => {
    await markPending(tx, rule.instanceId)
    await tx
      .delete(instanceFirewallRuleTable)
      .where(eq(instanceFirewallRuleTable.id, rule.id))
  })

  const jobId = await queueSync(rule.instanceId)

  await logActivity(db, "firewall_rule_deleted", {
    ...actor,
    metadata: {},
    organizationId,
    referenceId: rule.instanceId,
    referenceType: "instance",
  })

  return { id: rule.id, jobId }
}

export async function reorderInstanceFirewallRules(
  db: DB,
  input: {
    actor: UserActivityActor
    instance: RuleInstance
    orderedRuleIds: string[]
  },
) {
  const { actor, instance, orderedRuleIds } = input

  const rules = await db.query.instanceFirewallRuleTable.findMany({
    columns: { id: true },
    where: (r, { eq }) => eq(r.instanceId, instance.id),
  })
  assertCompleteOrder(
    orderedRuleIds,
    rules.map((r) => r.id),
  )

  await db.transaction(async (tx) => {
    await markPending(tx, instance.id)

    // Two passes so the unique (instance, priority) index never sees a
    // duplicate: first to negative placeholders, then to final values.
    for (const [idx, id] of orderedRuleIds.entries()) {
      await tx
        .update(instanceFirewallRuleTable)
        .set({ priority: -(idx + 1) })
        .where(eq(instanceFirewallRuleTable.id, id))
    }
    for (const [idx, id] of orderedRuleIds.entries()) {
      await tx
        .update(instanceFirewallRuleTable)
        .set({ priority: (idx + 1) * FIREWALL_RULE_PRIORITY_STEP })
        .where(eq(instanceFirewallRuleTable.id, id))
    }
  })

  const jobId = await queueSync(instance.id)

  await logActivity(db, "firewall_rule_reordered", {
    ...actor,
    metadata: { ruleIds: orderedRuleIds },
    organizationId: instance.organizationId,
    referenceId: instance.id,
    referenceType: "instance",
  })

  return { id: instance.id, jobId }
}
