import { TRPCError } from "@trpc/server"
import { and, eq, isNotNull, isNull } from "drizzle-orm"

import { purgeApiKeys } from "@/modules/api-keys/services/api-key-storage"
import { detachDeleteInstanceJob } from "@/modules/instances/queues/delete-instance-queue"
import { addSecurityGroupSyncJob } from "@/modules/security-groups/queues/security-group-sync-queue"
import {
  apikey as apikeyTable,
  instanceTable,
  organization as organizationTable,
  securityGroupTable,
  user as userTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

export interface DeletionBlockers {
  activeInstanceCount: number
  isActorDefault: boolean
  strandedMembers: { id: string; name: string }[]
}

async function loadMembers(db: DB, organizationId: string) {
  return db.query.member.findMany({
    columns: { userId: true },
    where: (m, { eq }) => eq(m.organizationId, organizationId),
    with: {
      user: {
        columns: { defaultOrganizationId: true, name: true },
        with: { members: { columns: { organizationId: true } } },
      },
    },
  })
}

async function isDefaultFor(db: DB, userId: string, organizationId: string) {
  const user = await db.query.user.findFirst({
    columns: { defaultOrganizationId: true },
    where: (u, { eq }) => eq(u.id, userId),
  })
  return user?.defaultOrganizationId === organizationId
}

function blockersFrom(
  organizationId: string,
  activeInstanceCount: number,
  isActorDefault: boolean,
  members: Awaited<ReturnType<typeof loadMembers>>,
): DeletionBlockers {
  return {
    activeInstanceCount,
    isActorDefault,
    // Every user needs an organization to land in.
    strandedMembers: members
      .filter((m) =>
        m.user.members.every(
          (other) => other.organizationId === organizationId,
        ),
      )
      .map((m) => ({ id: m.userId, name: m.user.name })),
  }
}

async function countActiveInstances(db: DB, organizationId: string) {
  return db.$count(
    instanceTable,
    and(
      eq(instanceTable.organizationId, organizationId),
      isNull(instanceTable.deletedAt),
    ),
  )
}

/** What currently stops `actorId` from deleting the organization. */
export async function findDeletionBlockers(
  db: DB,
  organizationId: string,
  actorId: string,
): Promise<DeletionBlockers> {
  const [activeInstanceCount, isActorDefault, members] = await Promise.all([
    countActiveInstances(db, organizationId),
    isDefaultFor(db, actorId, organizationId),
    loadMembers(db, organizationId),
  ])
  return blockersFrom(
    organizationId,
    activeInstanceCount,
    isActorDefault,
    members,
  )
}

export async function deleteOrganization(
  db: DB,
  organizationId: string,
  actorId: string,
): Promise<{ id: string; name: string } | null> {
  const org = await db.query.organization.findFirst({
    columns: { id: true, name: true },
    where: (o, { eq }) => eq(o.id, organizationId),
  })
  if (!org) return null

  const [activeInstanceCount, isActorDefault, members] = await Promise.all([
    countActiveInstances(db, org.id),
    isDefaultFor(db, actorId, org.id),
    loadMembers(db, org.id),
  ])
  const blockers = blockersFrom(
    org.id,
    activeInstanceCount,
    isActorDefault,
    members,
  )

  if (blockers.isActorDefault) {
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "This is your default organization. Choose another default before deleting it.",
    })
  }
  if (blockers.activeInstanceCount > 0) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Delete all active resources before deleting this organization",
    })
  }
  if (blockers.strandedMembers.length > 0) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `${blockers.strandedMembers.map((m) => m.name).join(", ")} would be left without an organization.`,
    })
  }

  // Their rows go with the organization, but their VMs and addresses are only
  // cleaned up by the delete job. Done first, so nothing is deleted when the
  // queue is unreachable.
  const pendingInstances = await db.query.instanceTable.findMany({
    columns: { hostname: true, id: true, pveVmid: true },
    where: (i, { and, eq, isNotNull, ne }) =>
      and(
        eq(i.organizationId, org.id),
        isNotNull(i.deletedAt),
        ne(i.status, "deleted"),
      ),
    with: { ipAllocations: { columns: { id: true } } },
  })
  for (const instance of pendingInstances) {
    await detachDeleteInstanceJob({
      detached: {
        hostname: instance.hostname,
        ipAllocationIds: instance.ipAllocations.map((a) => a.id),
        organizationId: org.id,
        pveVmid: instance.pveVmid,
      },
      instanceId: instance.id,
    })
  }

  const keys = await db
    .select({
      id: apikeyTable.id,
      key: apikeyTable.key,
      referenceId: apikeyTable.referenceId,
    })
    .from(apikeyTable)
    .where(eq(apikeyTable.referenceId, org.id))

  await purgeApiKeys(db, keys)

  // Their rows go with the organization; the worker then removes each group
  // from Proxmox (it deletes groups whose row is gone).
  const securityGroups = await db
    .select({
      id: securityGroupTable.id,
      pveName: securityGroupTable.pveName,
    })
    .from(securityGroupTable)
    .where(eq(securityGroupTable.organizationId, org.id))

  await db.transaction(async (tx) => {
    // Point anyone who defaults to this org at one they are still in.
    for (const m of members) {
      if (m.user.defaultOrganizationId !== org.id) continue
      const next = m.user.members.find(
        (other) => other.organizationId !== org.id,
      )
      await tx
        .update(userTable)
        .set({ defaultOrganizationId: next?.organizationId ?? null })
        .where(eq(userTable.id, m.userId))
    }
    await tx
      .delete(instanceTable)
      .where(
        and(
          eq(instanceTable.organizationId, org.id),
          isNotNull(instanceTable.deletedAt),
        ),
      )
    await tx.delete(organizationTable).where(eq(organizationTable.id, org.id))
  })

  for (const group of securityGroups) {
    await addSecurityGroupSyncJob({
      organizationId: org.id,
      pveName: group.pveName,
      securityGroupId: group.id,
    })
  }

  return org
}
