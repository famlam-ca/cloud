import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import type { activityUserSchema } from "@/modules/activity/schemas/activity"
import { logActivity } from "@/modules/activity/services/activity"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import {
  accessBindingTable,
  accessOverrideTable,
  accessRoleTable,
  instanceTable,
  member as organizationMemberTable,
  user as userTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { isUniqueConstraintError } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"
import {
  loadAccessInput,
  loadOrgRoles,
  parseMemberRoles,
} from "@/server/permissions/load"
import type {
  ManageDenial,
  RoleChangeDenial,
} from "@/server/permissions/manage"
import {
  manageDenial,
  missingForGrant,
  roleChangeDenial,
} from "@/server/permissions/manage"
import {
  PERMISSION_KEYS,
  getPermissionDefinition,
} from "@/server/permissions/registry"
import { effectivePermissions } from "@/server/permissions/resolve"
import {
  SYSTEM_ROLE_LABELS,
  SYSTEM_ROLE_PERMISSIONS,
  isEditableSystemRole,
  isSystemRole,
  withPrerequisites,
} from "@/server/permissions/roles"
import type { SystemRole } from "@/server/permissions/roles"

const DENIAL_MESSAGES: Record<ManageDenial, string> = {
  "cannot-manage-self": "You cannot change your own access",
  "target-is-owner": "Owners always have full access and cannot be managed",
  "target-outranks-you":
    "You can only change access for members who rank below you",
}

const BASE_ROLES = ["owner", "admin", "member"] as const

const permissionSchema = z.enum(PERMISSION_KEYS)
const roleNameSchema = z.string().trim().min(1).max(40)
const roleDescriptionSchema = z.string().trim().max(200).nullish()
const effectSchema = z.enum(["allow", "deny"])

const roleOutputSchema = z.object({
  assignable: z.boolean(),
  bindingCount: z.number(),
  defaultPermissions: z.array(z.string()).nullable(),
  description: z.string().nullable(),
  editable: z.boolean(),
  kind: z.enum(["custom", "system"]),
  label: z.string(),
  modified: z.boolean(),
  name: z.string(),
  permissions: z.array(z.string()),
})

const ROLE_CHANGE_MESSAGES: Record<RoleChangeDenial, string> = {
  "cannot-change-own-role": "You cannot change your own role",
  "last-owner": "An organization needs at least one owner",
  "only-owners-change-roles": "Only owners can change a member's role",
}

function memberRoleName(role: string) {
  return parseMemberRoles(role)
    .map((part) =>
      isSystemRole(part) ? SYSTEM_ROLE_LABELS[part as SystemRole] : part,
    )
    .join(", ")
}

const bindingSchema = z.object({
  createdAt: z.date(),
  id: z.string(),
  instanceHostname: z.string().nullable(),
  instanceId: z.string().nullable(),
  role: z.string(),
})

const overrideSchema = z.object({
  createdAt: z.date(),
  effect: effectSchema,
  id: z.string(),
  instanceHostname: z.string().nullable(),
  instanceId: z.string().nullable(),
  permission: z.string(),
  reason: z.string().nullable(),
})

interface Ctx {
  db: DB
  organizationId: string
  session: {
    session: { userId: string }
    user: z.infer<typeof activityUserSchema>
  }
}

/**
 * Checks that the current user may change `targetMemberId`'s access, and
 * returns what the callers need. Throws otherwise.
 *
 * - needs `access:manage`
 * - target must be in the same organization (NOT_FOUND otherwise)
 * - see `manageDenial` for who may change whom
 */
async function requireManageTarget(ctx: Ctx, targetMemberId: string) {
  const userId = ctx.session.session.userId

  const granterAccess = await assertCan({
    organizationId: ctx.organizationId,
    permission: "access:manage",
    userId,
  })

  const [granter, target] = await Promise.all([
    getMemberByUser(ctx.db, ctx.organizationId, userId),
    getMemberById(ctx.db, ctx.organizationId, targetMemberId),
  ])

  if (!granter || !target) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Member not found" })
  }

  const denial = manageDenial({
    granterMemberId: granter.id,
    granterRoles: parseMemberRoles(granter.role),
    targetMemberId: target.id,
    targetRoles: parseMemberRoles(target.role),
  })

  if (denial) {
    throw new TRPCError({ code: "FORBIDDEN", message: DENIAL_MESSAGES[denial] })
  }

  return { granterAccess, target, userId }
}

async function getMemberByUser(db: DB, organizationId: string, userId: string) {
  const [row] = await db
    .select({
      id: organizationMemberTable.id,
      name: userTable.name,
      role: organizationMemberTable.role,
      userId: organizationMemberTable.userId,
    })
    .from(organizationMemberTable)
    .innerJoin(userTable, eq(userTable.id, organizationMemberTable.userId))
    .where(
      and(
        eq(organizationMemberTable.organizationId, organizationId),
        eq(organizationMemberTable.userId, userId),
      ),
    )
  return row
}

async function getMemberById(db: DB, organizationId: string, memberId: string) {
  const [row] = await db
    .select({
      id: organizationMemberTable.id,
      name: userTable.name,
      role: organizationMemberTable.role,
      userId: organizationMemberTable.userId,
    })
    .from(organizationMemberTable)
    .innerJoin(userTable, eq(userTable.id, organizationMemberTable.userId))
    .where(
      and(
        eq(organizationMemberTable.organizationId, organizationId),
        eq(organizationMemberTable.id, memberId),
      ),
    )
  return row
}

async function getScopeInstance(
  db: DB,
  organizationId: string,
  instanceId: string | null,
) {
  if (instanceId === null) return null

  const instance = await db.query.instanceTable.findFirst({
    columns: { hostname: true, id: true },
    where: (i, { and, eq }) =>
      and(eq(i.id, instanceId), eq(i.organizationId, organizationId)),
  })

  if (!instance) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Instance not found",
    })
  }

  return instance
}

type OrgRoles = Awaited<ReturnType<typeof loadOrgRoles>>

function findRole(roles: OrgRoles, key: string) {
  return roles.find((r: OrgRoles[number]) => r.key === key)
}

function displayName(role: OrgRoles[number]) {
  return role.kind === "custom"
    ? (role.name ?? role.key)
    : SYSTEM_ROLE_LABELS[role.key as SystemRole]
}

/** Roles that can be bound to a member. Owner is base role role. */
function assertAssignable(roles: OrgRoles, key: string) {
  const role = findRole(roles, key)
  if (!role || key === "owner") {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Role not found",
    })
  }
  return role
}

/**
 * Nobody can hand out permissions they do not hold themselves. Only the
 * permissions a change adds are checked, so removing a permission you lack is
 * fine.
 */
function assertCanGrantAdded(
  granter: Parameters<typeof missingForGrant>[0]["granter"],
  before: readonly string[],
  after: readonly string[],
) {
  const added = after.filter((key) => !before.includes(key))
  const missing = missingForGrant({ granter, permissions: added })
  if (missing.length > 0) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `You cannot grant permissions you do not hold: ${missing.join(", ")}`,
    })
  }
}

function sameSet(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((key) => b.includes(key))
}

function actor(ctx: Ctx) {
  return {
    actorId: ctx.session.session.userId,
    actorSnapshot: ctx.session.user,
    actorType: "user" as const,
    channel: "api" as const,
  }
}

export const accessRouter = createTRPCRouter({
  addBinding: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/access/binding",
          summary: "Give a member a role, organization-wide or on one instance",
          tags: ["Access"],
        }),
      ),
    )
    .input(
      z.object({
        instanceId: z.string().nullable(),
        memberId: z.string(),
        role: z.string().min(1),
      }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { granterAccess, target, userId } = await requireManageTarget(
        ctx,
        input.memberId,
      )

      const instance = await getScopeInstance(
        ctx.db,
        ctx.organizationId,
        input.instanceId,
      )

      const orgRoles = await loadOrgRoles(ctx.organizationId)
      const role = assertAssignable(orgRoles, input.role)

      const missing = missingForGrant({
        granter: granterAccess,
        instanceId: input.instanceId ?? undefined,
        permissions: role.permissions,
      })

      if (missing.length > 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `You cannot assign this role because you do not hold all of its permissions: ${missing.join(", ")}`,
        })
      }

      const [created] = await ctx.db
        .insert(accessBindingTable)
        .values({
          createdByUserId: userId,
          id: randomUUID(),
          instanceId: input.instanceId,
          memberId: target.id,
          role: role.key,
        })
        .onConflictDoNothing()
        .returning({ id: accessBindingTable.id })

      if (!created) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "This member already has that role on this instance",
        })
      }

      await logActivity(ctx.db, "access_binding_added", {
        ...actor(ctx),
        metadata: {
          instanceHostname: instance?.hostname ?? null,
          instanceId: input.instanceId,
          memberName: target.name,
          role: displayName(role),
        },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { id: created.id }
    }),

  createRole: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/access/role",
          summary: "Create a custom role",
          tags: ["Access"],
        }),
      ),
    )
    .input(
      z.object({
        description: roleDescriptionSchema,
        name: roleNameSchema,
        permissions: z.array(permissionSchema).min(1),
      }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:manage",
        userId: ctx.session.session.userId,
      })

      const permissions = withPrerequisites(input.permissions)
      assertCanGrantAdded(access, [], permissions)

      const taken = Object.values(SYSTEM_ROLE_LABELS).some(
        (label) => label.toLowerCase() === input.name.toLowerCase(),
      )
      const id = randomUUID()

      const [created] = taken
        ? []
        : await ctx.db
            .insert(accessRoleTable)
            .values({
              createdByUserId: ctx.session.session.userId,
              description: input.description || null,
              id,
              name: input.name,
              organizationId: ctx.organizationId,
              permissions,
            })
            .onConflictDoNothing()
            .returning({ id: accessRoleTable.id })

      if (!created) {
        throw new TRPCError({
          code: "CONFLICT",
          message: " A role with this name already exists",
        })
      }

      await logActivity(ctx.db, "access_role_created", {
        ...actor(ctx),
        metadata: {
          permissions: permissions.length,
          roleName: input.name,
        },
        organizationId: ctx.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return { id }
    }),

  deleteRole: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/access/role/{key}",
          summary: "Delete a custom role",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ key: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:manage",
        userId: ctx.session.session.userId,
      })

      const role = await ctx.db.query.accessRoleTable.findFirst({
        where: (r, { and, eq, isNull }) =>
          and(
            eq(r.id, input.key),
            eq(r.organizationId, ctx.organizationId),
            isNull(r.systemKey),
          ),
      })

      if (!role) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found",
        })
      }

      const removed = await ctx.db.transaction(async (tx) => {
        const bindings = await tx
          .delete(accessBindingTable)
          .where(
            and(
              eq(accessBindingTable.role, role.id),
              inArray(
                accessBindingTable.memberId,
                tx
                  .select({ id: organizationMemberTable.id })
                  .from(organizationMemberTable)
                  .where(
                    eq(
                      organizationMemberTable.organizationId,
                      ctx.organizationId,
                    ),
                  ),
              ),
            ),
          )
          .returning({ memberId: accessBindingTable.memberId })

        await tx.delete(accessRoleTable).where(eq(accessRoleTable.id, role.id))

        return new Set(bindings.map((b) => b.memberId)).size
      })

      await logActivity(ctx.db, "access_role_deleted", {
        ...actor(ctx),
        metadata: {
          members: removed,
          roleName: role.name,
        },
        organizationId: ctx.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  forInstance: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/access/instance",
          summary: "List the current user's permissions on an instance",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string() }))
    .output(z.object({ permissions: z.array(z.string()) }))
    .query(async ({ ctx, input }) => {
      const access = await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "instance:read",
        userId: ctx.session.user.id,
      })

      return {
        permissions: [...effectivePermissions(access, input.instanceId)],
      }
    }),

  forOrg: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/access/organization",
          summary: "List the current user's organization-wide permissions",
          tags: ["Access"],
        }),
      ),
    )
    .output(z.object({ permissions: z.array(z.string()) }))
    .query(async ({ ctx }) => {
      const access = await loadAccessInput({
        organizationId: ctx.organizationId,
        userId: ctx.session.user.id,
      })

      if (!access) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      return { permissions: [...effectivePermissions(access)] }
    }),

  memberAccess: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/access/member",
          summary: "Get one member's roles, overrides and effective access",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ memberId: z.string() }))
    .output(
      z.object({
        bindings: z.array(bindingSchema),
        effective: z.array(z.string()),
        instances: z.array(z.object({ hostname: z.string(), id: z.string() })),
        overrides: z.array(overrideSchema),
      }),
    )
    .query(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:read",
        userId: ctx.session.session.userId,
      })

      const target = await getMemberById(
        ctx.db,
        ctx.organizationId,
        input.memberId,
      )

      if (!target) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Member not found",
        })
      }

      const [instances, bindings, overrides, targetAccess] = await Promise.all([
        ctx.db.query.instanceTable.findMany({
          columns: { hostname: true, id: true },
          orderBy: (i, { asc }) => asc(i.hostname),
          where: (i, { and, eq, isNull }) =>
            and(eq(i.organizationId, ctx.organizationId), isNull(i.deletedAt)),
        }),
        ctx.db
          .select()
          .from(accessBindingTable)
          .where(eq(accessBindingTable.memberId, target.id)),
        ctx.db
          .select()
          .from(accessOverrideTable)
          .where(eq(accessOverrideTable.memberId, target.id)),
        loadAccessInput({
          organizationId: ctx.organizationId,
          userId: target.userId,
        }),
      ])

      const knownHosts = new Map(instances.map((i) => [i.id, i.hostname]))
      const missingIds = [
        ...bindings.map((b) => b.instanceId),
        ...overrides.map((o) => o.instanceId),
      ].filter((id): id is string => !!id && !knownHosts.has(id))

      if (missingIds.length > 0) {
        const extra = await ctx.db
          .select({
            hostname: instanceTable.hostname,
            id: instanceTable.id,
          })
          .from(instanceTable)
          .where(inArray(instanceTable.id, missingIds))
        for (const row of extra) knownHosts.set(row.id, row.hostname)
      }

      const host = (id: string | null) =>
        id ? (knownHosts.get(id) ?? null) : null

      return {
        bindings: bindings.map((b) => ({
          createdAt: b.createdAt,
          id: b.id,
          instanceHostname: host(b.instanceId),
          instanceId: b.instanceId,
          role: b.role,
        })),
        effective: targetAccess ? [...effectivePermissions(targetAccess)] : [],
        instances,
        overrides: overrides.map((o) => ({
          createdAt: o.createdAt,
          effect: o.effect,
          id: o.id,
          instanceHostname: host(o.instanceId),
          instanceId: o.instanceId,
          permission: o.permission,
          reason: o.reason,
        })),
      }
    }),

  members: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/access/members",
          summary: "List the organization's members and their access summary",
          tags: ["Access"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          bindingCount: z.number(),
          email: z.string(),
          id: z.string(),
          image: z.string().nullable(),
          manageable: z.boolean(),
          name: z.string(),
          overrideCount: z.number(),
          role: z.string(),
          roleChangeable: z.boolean(),
          userId: z.string(),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const userId = ctx.session.session.userId

      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:read",
        userId,
      })

      const rows = await ctx.db
        .select({
          email: userTable.email,
          id: organizationMemberTable.id,
          image: userTable.image,
          name: userTable.name,
          role: organizationMemberTable.role,
          userId: organizationMemberTable.userId,
        })
        .from(organizationMemberTable)
        .innerJoin(userTable, eq(userTable.id, organizationMemberTable.userId))
        .where(eq(organizationMemberTable.organizationId, ctx.organizationId))
        .orderBy(userTable.name)

      const memberIds = rows.map((r) => r.id)

      const [bindings, overrides] =
        memberIds.length === 0
          ? [[], []]
          : await Promise.all([
              ctx.db
                .select({ memberId: accessBindingTable.memberId })
                .from(accessBindingTable)
                .where(inArray(accessBindingTable.memberId, memberIds)),
              ctx.db
                .select({ memberId: accessOverrideTable.memberId })
                .from(accessOverrideTable)
                .where(inArray(accessOverrideTable.memberId, memberIds)),
            ])

      const count = (list: { memberId: string }[], id: string) =>
        list.filter((row) => row.memberId === id).length

      const granter = rows.find((r) => r.userId === userId)
      const ownerCount = rows.filter((r) =>
        parseMemberRoles(r.role).includes("owner"),
      ).length
      const canManage = effectivePermissions(access).has("access:manage")

      return rows.map((row) => ({
        bindingCount: count(bindings, row.id),
        email: row.email,
        id: row.id,
        image: row.image,
        manageable:
          canManage &&
          !!granter &&
          manageDenial({
            granterMemberId: granter.id,
            granterRoles: parseMemberRoles(granter.role),
            targetMemberId: row.id,
            targetRoles: parseMemberRoles(row.role),
          }) === null,
        name: row.name,
        overrideCount: count(overrides, row.id),
        role: row.role,
        roleChangeable:
          canManage &&
          !!granter &&
          roleChangeDenial({
            granterMemberId: granter.id,
            granterRoles: parseMemberRoles(granter.role),
            ownerCount,
            targetMemberId: row.id,
            targetRoles: parseMemberRoles(row.role),
          }) === null,
        userId: row.userId,
      }))
    }),

  removeBinding: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/access/binding/{id}",
          summary: "Remove a role assignment from a member",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const binding = await ctx.db.query.accessBindingTable.findFirst({
        where: (b, { eq }) => eq(b.id, input.id),
      })

      const owner = binding
        ? await getMemberById(ctx.db, ctx.organizationId, binding.memberId)
        : undefined

      if (!binding || !owner) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found",
        })
      }

      const { target } = await requireManageTarget(ctx, binding.memberId)

      const instance = await getScopeInstance(
        ctx.db,
        ctx.organizationId,
        binding.instanceId,
      ).catch(() => null)

      const orgRoles = await loadOrgRoles(ctx.organizationId)
      const boundRole = findRole(orgRoles, binding.role)

      const [deleted] = await ctx.db
        .delete(accessBindingTable)
        .where(eq(accessBindingTable.id, binding.id))
        .returning({ id: accessBindingTable.id })

      if (!deleted) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found",
        })
      }

      await logActivity(ctx.db, "access_binding_removed", {
        ...actor(ctx),
        metadata: {
          instanceHostname: instance?.hostname ?? null,
          instanceId: binding.instanceId,
          memberName: target.name,
          role: boundRole ? displayName(boundRole) : binding.role,
        },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  removeMember: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/access/member/{memberId}/remove",
          summary: "Remove a member from the organization",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ memberId: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      // Same rank rules as editing access: nobody removes themselves,
      // owners are untouchable, admins only remove plain members.
      const { target } = await requireManageTarget(ctx, input.memberId)

      // Role assignments and overrides go with the member, and any
      // API key they created stops working because its creator left.
      await ctx.db
        .delete(organizationMemberTable)
        .where(eq(organizationMemberTable.id, target.id))

      await logActivity(ctx.db, "member_removed", {
        ...actor(ctx),
        metadata: { memberName: target.name },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  removeOverride: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/access/override/{id}",
          summary: "Remove a permission override from a member",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const override = await ctx.db.query.accessOverrideTable.findFirst({
        where: (o, { eq }) => eq(o.id, input.id),
      })

      const owner = override
        ? await getMemberById(ctx.db, ctx.organizationId, override.memberId)
        : undefined

      if (!override || !owner) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Override not found",
        })
      }

      const { target } = await requireManageTarget(ctx, override.memberId)

      const instance = await getScopeInstance(
        ctx.db,
        ctx.organizationId,
        override.instanceId,
      ).catch(() => null)

      const [deleted] = await ctx.db
        .delete(accessOverrideTable)
        .where(eq(accessOverrideTable.id, override.id))
        .returning({ id: accessOverrideTable.id })

      if (!deleted) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Override not found",
        })
      }

      await logActivity(ctx.db, "access_override_removed", {
        ...actor(ctx),
        metadata: {
          effect: override.effect,
          instanceHostname: instance?.hostname ?? null,
          instanceId: override.instanceId,
          memberName: target.name,
          permission: override.permission,
        },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  resetRole: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/access/role/{key}/reset",
          summary: "Restore a built-in role to its default permissions",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ key: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:manage",
        userId: ctx.session.session.userId,
      })

      const roles = await loadOrgRoles(ctx.organizationId)
      const role = findRole(roles, input.key)

      if (!role || !isEditableSystemRole(input.key)) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found",
        })
      }

      const defaults = [...SYSTEM_ROLE_PERMISSIONS[input.key as SystemRole]]
      assertCanGrantAdded(access, role.permissions, defaults)

      await ctx.db
        .delete(accessRoleTable)
        .where(
          and(
            eq(accessRoleTable.organizationId, ctx.organizationId),
            eq(accessRoleTable.systemKey, input.key),
          ),
        )

      await logActivity(ctx.db, "access_role_updated", {
        ...actor(ctx),
        metadata: {
          added: defaults.filter((key) => !role.permissions.includes(key)),
          removed: role.permissions.filter(
            (key: string) => !defaults.some((permission) => permission === key),
          ),
          roleName: displayName(role),
        },
        organizationId: ctx.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  roles: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/access/roles",
          summary: "List roles and the permissions each one grants",
          tags: ["Access"],
        }),
      ),
    )
    .output(z.array(roleOutputSchema))
    .query(async ({ ctx }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:read",
        userId: ctx.session.session.userId,
      })

      const [roles, bindingCounts] = await Promise.all([
        loadOrgRoles(ctx.organizationId),
        ctx.db
          .select({
            n: count(),
            role: accessBindingTable.role,
          })
          .from(accessBindingTable)
          .innerJoin(
            organizationMemberTable,
            eq(organizationMemberTable.id, accessBindingTable.memberId),
          )
          .where(eq(organizationMemberTable.organizationId, ctx.organizationId))
          .groupBy(accessBindingTable.role),
      ])

      const used = new Map(
        bindingCounts.map((b: { n: number; role: string }) => [b.role, b.n]),
      )

      return roles.map((r) => {
        const defaults: readonly string[] | undefined =
          r.kind === "system"
            ? SYSTEM_ROLE_PERMISSIONS[r.key as SystemRole]
            : undefined

        return {
          assignable: r.key !== "owner",
          bindingCount: used.get(r.key) ?? 0,
          defaultPermissions: defaults ? [...defaults] : null,
          description: r.description,
          editable: r.kind === "custom" || isEditableSystemRole(r.key),
          kind: r.kind,
          label: displayName(r),
          modified: r.modified,
          name: r.key,
          permissions: r.permissions,
        }
      })
    }),

  setMemberRole: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/access/member/role",
          summary: "Change a member's role",
          tags: ["Access"],
        }),
      ),
    )
    .input(
      z.object({
        memberId: z.string(),
        role: z.enum(BASE_ROLES),
      }),
    )
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.session.userId

      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:manage",
        userId,
      })

      const [granter, target, [owners]] = await Promise.all([
        getMemberByUser(ctx.db, ctx.organizationId, userId),
        getMemberById(ctx.db, ctx.organizationId, input.memberId),
        ctx.db
          .select({ n: count() })
          .from(organizationMemberTable)
          .where(
            and(
              eq(organizationMemberTable.organizationId, ctx.organizationId),
              sql`'owner' = any(string_to_array(replace(${organizationMemberTable.role}, ' ', ''), ','))`,
            ),
          ),
      ])

      if (!granter || !target) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Member not found",
        })
      }

      const denial = roleChangeDenial({
        granterMemberId: granter.id,
        granterRoles: parseMemberRoles(granter.role),
        ownerCount: owners.n ?? 0,
        targetMemberId: target.id,
        targetRoles: parseMemberRoles(target.role),
      })

      if (denial) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: ROLE_CHANGE_MESSAGES[denial],
        })
      }

      if (target.role === input.role) return { success: true }

      await ctx.db
        .update(organizationMemberTable)
        .set({ role: input.role })
        .where(eq(organizationMemberTable.id, target.id))

      await logActivity(ctx.db, "access_member_role_changed", {
        ...actor(ctx),
        metadata: {
          from: memberRoleName(target.role),
          memberName: target.name,
          to: SYSTEM_ROLE_LABELS[input.role],
        },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { success: true }
    }),

  setOverride: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/access/override",
          summary: "Allow or deny one permission for a member",
          tags: ["Access"],
        }),
      ),
    )
    .input(
      z.object({
        effect: effectSchema,
        instanceId: z.string().nullable(),
        memberId: z.string(),
        permission: permissionSchema,
        reason: z.string().trim().max(200).nullish(),
      }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { granterAccess, target, userId } = await requireManageTarget(
        ctx,
        input.memberId,
      )

      const scope = input.instanceId === null ? "org" : "instance"
      if (!getPermissionDefinition(input.permission).scopes.includes(scope)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            scope === "instance"
              ? "This permission can not be limited to one instance"
              : "This permission can not be set organization-wide",
        })
      }

      const instance = await getScopeInstance(
        ctx.db,
        ctx.organizationId,
        input.instanceId,
      )

      if (input.effect === "allow") {
        const missing = missingForGrant({
          granter: granterAccess,
          instanceId: input.instanceId ?? undefined,
          permissions: [input.permission],
        })

        if (missing.length > 0) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `You can not allow ${input.permission} because you do not have it`,
          })
        }
      }

      const id = randomUUID()

      await ctx.db.transaction(async (tx) => {
        await tx
          .delete(accessOverrideTable)
          .where(
            and(
              eq(accessOverrideTable.memberId, target.id),
              eq(accessOverrideTable.permission, input.permission),
              input.instanceId === null
                ? isNull(accessOverrideTable.instanceId)
                : eq(accessOverrideTable.instanceId, input.instanceId),
            ),
          )

        await tx.insert(accessOverrideTable).values({
          createdByUserId: userId,
          effect: input.effect,
          id,
          instanceId: input.instanceId,
          memberId: target.id,
          permission: input.permission,
          reason: input.reason || null,
        })
      })

      await logActivity(ctx.db, "access_override_set", {
        ...actor(ctx),
        metadata: {
          effect: input.effect,
          instanceHostname: instance?.hostname ?? null,
          instanceId: input.instanceId,
          memberName: target.name,
          permission: input.permission,
        },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { id }
    }),

  updateRole: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/access/role/{key}",
          summary:
            "Change a custom role, or the permissions of an editable built-in role",
          tags: ["Access"],
        }),
      ),
    )
    .input(
      z.object({
        description: roleDescriptionSchema,
        key: z.string(),
        name: roleNameSchema.optional(),
        permissions: z.array(permissionSchema).min(1),
      }),
    )
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:manage",
        userId: ctx.session.session.userId,
      })

      const roles = await loadOrgRoles(ctx.organizationId)
      const role = findRole(roles, input.key)

      if (!role) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found",
        })
      }

      const permissions = withPrerequisites(input.permissions)
      assertCanGrantAdded(access, role.permissions, permissions)

      if (role.kind === "system") {
        if (!isEditableSystemRole(input.key)) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `${displayName(role)} always has the same permissions and cannot be changed`,
          })
        }

        const defaults = SYSTEM_ROLE_PERMISSIONS[input.key as SystemRole]
        const orgId = ctx.organizationId

        if (sameSet(permissions, defaults)) {
          await ctx.db
            .delete(accessRoleTable)
            .where(
              and(
                eq(accessRoleTable.organizationId, orgId),
                eq(accessRoleTable.systemKey, input.key),
              ),
            )
        } else {
          await ctx.db
            .insert(accessRoleTable)
            .values({
              createdByUserId: ctx.session.session.userId,
              id: randomUUID(),
              name: displayName(role),
              organizationId: orgId,
              permissions,
              systemKey: input.key,
            })
            .onConflictDoUpdate({
              set: { permissions },
              target: [
                accessRoleTable.organizationId,
                accessRoleTable.systemKey,
              ],
              targetWhere: sql`${accessRoleTable.systemKey} is not null`,
            })
        }
      } else {
        const name = input.name ?? role.name ?? ""
        const clashesWithBuiltIn = Object.values(SYSTEM_ROLE_LABELS).some(
          (label) => label.toLowerCase() === name.toLowerCase(),
        )

        const [updated] = clashesWithBuiltIn
          ? []
          : await ctx.db
              .update(accessRoleTable)
              .set({
                description: input.description || null,
                name,
                permissions,
              })
              .where(
                and(
                  eq(accessRoleTable.id, input.key),
                  eq(accessRoleTable.organizationId, ctx.organizationId),
                ),
              )
              .returning({ id: accessRoleTable.id })
              .catch((error: unknown) => {
                if (
                  isUniqueConstraintError(error, "access_role_name_unique_idx")
                ) {
                  return []
                }
                throw error
              })

        if (!updated) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "A role with this name already exists",
          })
        }
      }

      await logActivity(ctx.db, "access_role_updated", {
        ...actor(ctx),
        metadata: {
          added: permissions.filter(
            (key: string) => !role.permissions.includes(key),
          ),
          removed: role.permissions.filter(
            (key: string) => !(permissions as string[]).includes(key),
          ),
          roleName: displayName(role),
        },
        organizationId: ctx.organizationId,
        referenceId: ctx.session.session.userId,
        referenceType: "user",
      })

      return { success: true }
    }),
})
