import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import type { activityUserSchema } from "@/schemas/activity"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import {
  accessBindingTable,
  accessOverrideTable,
  instanceTable,
  member as organizationMemberTable,
  user as userTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"
import { loadAccessInput, parseMemberRoles } from "@/server/permissions/load"
import type { ManageDenial } from "@/server/permissions/manage"
import { manageDenial, missingForGrant } from "@/server/permissions/manage"
import {
  PERMISSION_KEYS,
  getPermissionDefinition,
} from "@/server/permissions/registry"
import { effectivePermissions } from "@/server/permissions/resolve"
import {
  SYSTEM_ROLE_LABELS,
  SYSTEM_ROLE_PERMISSIONS,
} from "@/server/permissions/roles"
import type { SystemRole } from "@/server/permissions/roles"
import { logActivity } from "@/server/services/activity"

const DENIAL_MESSAGES: Record<ManageDenial, string> = {
  "cannot-manage-self": "You cannot change your own access",
  "target-is-owner": "Owners always have full access and cannot be managed",
  "target-outranks-you":
    "You can only change access for members who rank below you",
}

const ASSIGNABLE_ROLES = (
  Object.keys(SYSTEM_ROLE_PERMISSIONS) as SystemRole[]
).filter((role) => role !== "owner")

const roleSchema = z.enum(ASSIGNABLE_ROLES as [SystemRole, ...SystemRole[]])
const permissionSchema = z.enum(PERMISSION_KEYS)
const effectSchema = z.enum(["allow", "deny"])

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
        role: roleSchema,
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

      const missing = missingForGrant({
        granter: granterAccess,
        instanceId: input.instanceId ?? undefined,
        permissions: SYSTEM_ROLE_PERMISSIONS[input.role],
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
          role: input.role,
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
          role: input.role,
        },
        organizationId: ctx.organizationId,
        referenceId: target.userId,
        referenceType: "user",
      })

      return { id: created.id }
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
          role: binding.role,
        },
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
    .output(
      z.array(
        z.object({
          assignable: z.boolean(),
          label: z.string(),
          name: z.string(),
          permissions: z.array(z.string()),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "access:read",
        userId: ctx.session.session.userId,
      })

      return (Object.keys(SYSTEM_ROLE_PERMISSIONS) as SystemRole[]).map(
        (name) => ({
          assignable: name !== "owner",
          label: SYSTEM_ROLE_LABELS[name],
          name,
          permissions: [...SYSTEM_ROLE_PERMISSIONS[name]],
        }),
      )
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
})
