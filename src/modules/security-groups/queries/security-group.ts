import { TRPCError } from "@trpc/server"
import type { Column, Table } from "drizzle-orm"
import { and, asc, eq, getTableName, isNull, sql } from "drizzle-orm"

import type { SecurityGroupSummary } from "@/modules/security-groups/schemas/security-group"
import { db } from "@/server/db"
import {
  instanceSecurityGroupTable,
  instanceTable,
  organization,
  securityGroupRuleTable,
  securityGroupTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

const NOT_FOUND_MESSAGE = "Security group not found"

/**
 * Load a group of `organizationId`. A group of another organization looks
 * exactly like one that does not exist. Check the caller's permission before
 * calling this, so the answer never depends on whether the group exists.
 */
export async function getOrgSecurityGroupOrThrow(
  securityGroupId: string,
  organizationId: string,
) {
  const group = await db.query.securityGroupTable.findFirst({
    where: (g, { and, eq }) =>
      and(eq(g.id, securityGroupId), eq(g.organizationId, organizationId)),
  })

  if (!group) {
    throw new TRPCError({ code: "NOT_FOUND", message: NOT_FOUND_MESSAGE })
  }

  return group
}

/** Load a rule together with its group, both of `organizationId`. */
export async function getOrgSecurityGroupRuleOrThrow(
  ruleId: string,
  organizationId: string,
) {
  const [row] = await db
    .select({
      group: securityGroupTable,
      rule: securityGroupRuleTable,
    })
    .from(securityGroupRuleTable)
    .innerJoin(
      securityGroupTable,
      eq(securityGroupTable.id, securityGroupRuleTable.securityGroupId),
    )
    .where(
      and(
        eq(securityGroupRuleTable.id, ruleId),
        eq(securityGroupTable.organizationId, organizationId),
      ),
    )

  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Rule not found" })
  }

  return row
}

/**
 * `"table"."column"`. Drizzle leaves columns unqualified in single-table
 * selects, which would bind them to the subquery's own table.
 */
function qualified(table: Table, column: Column) {
  return sql`${sql.identifier(getTableName(table))}.${sql.identifier(column.name)}`
}

const groupId = qualified(securityGroupTable, securityGroupTable.id)

/** Rules of the outer query's group. */
const ruleCountSql = sql<number>`(
  select count(*)::int
  from ${securityGroupRuleTable}
  where ${qualified(securityGroupRuleTable, securityGroupRuleTable.securityGroupId)} = ${groupId}
)`.mapWith(Number)

/** Rules of the outer query's group that are switched off. */
const disabledRuleCountSql = sql<number>`(
  select count(*)::int
  from ${securityGroupRuleTable}
  where ${qualified(securityGroupRuleTable, securityGroupRuleTable.securityGroupId)} = ${groupId}
    and not ${qualified(securityGroupRuleTable, securityGroupRuleTable.enabled)}
)`.mapWith(Number)

/** Instances the outer query's group is attached to, except deleted ones. */
const attachedCountSql = sql<number>`(
  select count(*)::int
  from ${instanceSecurityGroupTable}
  inner join ${instanceTable}
    on ${qualified(instanceTable, instanceTable.id)} = ${qualified(instanceSecurityGroupTable, instanceSecurityGroupTable.instanceId)}
  where ${qualified(instanceSecurityGroupTable, instanceSecurityGroupTable.securityGroupId)} = ${groupId}
    and ${qualified(instanceTable, instanceTable.deletedAt)} is null
)`.mapWith(Number)

const summaryColumns = {
  attachedCount: attachedCountSql,
  createdAt: securityGroupTable.createdAt,
  description: securityGroupTable.description,
  id: securityGroupTable.id,
  name: securityGroupTable.name,
  ruleCount: ruleCountSql,
  syncedAt: securityGroupTable.syncedAt,
  syncError: securityGroupTable.syncError,
  syncStatus: securityGroupTable.syncStatus,
  updatedAt: securityGroupTable.updatedAt,
}

export async function listSecurityGroupSummaries(
  organizationId: string,
): Promise<SecurityGroupSummary[]> {
  return db
    .select(summaryColumns)
    .from(securityGroupTable)
    .where(eq(securityGroupTable.organizationId, organizationId))
    .orderBy(asc(securityGroupTable.name))
}

/**
 * Every organization's groups with their owner, for the platform admin. Not
 * scoped to an organization: only admin procedures may call it.
 */
export async function listSecurityGroupsAcrossOrganizations() {
  return db
    .select({
      ...summaryColumns,
      disabledRuleCount: disabledRuleCountSql,
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      pveName: securityGroupTable.pveName,
    })
    .from(securityGroupTable)
    .innerJoin(
      organization,
      eq(organization.id, securityGroupTable.organizationId),
    )
    .orderBy(asc(organization.name), asc(securityGroupTable.name))
}

export async function getSecurityGroupSummaryOrThrow(
  securityGroupId: string,
  organizationId: string,
): Promise<SecurityGroupSummary> {
  const [group] = await db
    .select(summaryColumns)
    .from(securityGroupTable)
    .where(
      and(
        eq(securityGroupTable.id, securityGroupId),
        eq(securityGroupTable.organizationId, organizationId),
      ),
    )

  if (!group) {
    throw new TRPCError({ code: "NOT_FOUND", message: NOT_FOUND_MESSAGE })
  }

  return group
}

/** Instances (not deleted) the group is attached to, by hostname. */
export async function listAttachedInstances(
  database: DB,
  securityGroupId: string,
) {
  return database
    .select({
      attachedAt: instanceSecurityGroupTable.createdAt,
      hostname: instanceTable.hostname,
      id: instanceTable.id,
      status: instanceTable.status,
    })
    .from(instanceSecurityGroupTable)
    .innerJoin(
      instanceTable,
      eq(instanceTable.id, instanceSecurityGroupTable.instanceId),
    )
    .where(
      and(
        eq(instanceSecurityGroupTable.securityGroupId, securityGroupId),
        isNull(instanceTable.deletedAt),
      ),
    )
    .orderBy(asc(instanceTable.hostname))
}

/** Groups attached to an instance, in the order Proxmox evaluates them. */
export async function listInstanceSecurityGroups(instanceId: string) {
  return db
    .select({
      attachedAt: instanceSecurityGroupTable.createdAt,
      description: securityGroupTable.description,
      name: securityGroupTable.name,
      ruleCount: ruleCountSql,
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
