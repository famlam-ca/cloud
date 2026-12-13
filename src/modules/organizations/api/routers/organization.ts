import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { APIError } from "better-auth"
import { and, count, eq, exists, inArray, isNull } from "drizzle-orm"
import * as z from "zod"

import { GLOBAL_API_KEY_CONFIG_ID } from "@/constants/auth"
import { slugify } from "@/lib/slugify"
import { toTRPCError } from "@/lib/to-trpc-error"
import { logActivity } from "@/modules/activity/services/activity"
import {
  createOrganizationSchema,
  deleteOrganizationSchema,
  selectOrganizationSchema,
  updateOrganizationSchema,
} from "@/modules/organizations/schemas/organization"
import {
  deleteOrganization,
  findDeletionBlockers,
} from "@/modules/organizations/services/organization"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { auth } from "@/server/auth"
import { resolveActiveOrganizationId } from "@/server/auth/organization"
import {
  apiKeyCreatorTable,
  apikey,
  instanceFirewallRuleTable,
  instanceTable,
  ipAllocationTable,
  member as memberTable,
  networkTable,
  member as organizationMemberTable,
  organization as organizationTable,
  securityGroupTable,
  sshKeyTable,
  user as userTable,
} from "@/server/db/schema"
import { isUniqueConstraintError } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"
import { loadAccessInput } from "@/server/permissions/load"
import type { PermissionKey } from "@/server/permissions/registry"
import {
  type AccessInput,
  can,
  instanceFilter,
} from "@/server/permissions/resolve"

export const organizationRouter = createTRPCRouter({
  create: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/organization/create",
          summary: "Create a new organization",
          tags: ["Organization"],
        }),
      ),
    )
    .input(createOrganizationSchema)
    .output(
      selectOrganizationSchema.pick({ logo: true, name: true, slug: true }),
    )
    .mutation(async ({ ctx, input }) => {
      const slug = slugify(input.name)

      if (!slug) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Organization name must contain at least one letter or number",
        })
      }

      let org
      try {
        org = await auth.api.createOrganization({
          body: {
            keepCurrentActiveOrganization: false,
            logo: input.logo,
            name: input.name,
            slug,
            userId: ctx.session.user.id,
          },
          headers: ctx.headers,
        })
      } catch (error) {
        if (
          isUniqueConstraintError(error, "organization_slug_unique") ||
          (error instanceof APIError &&
            error.body?.code === "ORGANIZATION_SLUG_ALREADY_TAKEN")
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `Organization with slug "${slug}" already exists`,
          })
        }
        if (error instanceof APIError) throw toTRPCError(error)
        throw error
      }

      if (!org) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create organization",
        })
      }

      return {
        logo: org.logo ?? null,
        name: org.name,
        slug: org.slug,
      }
    }),

  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/organization/delete",
          summary: "Delete an organization",
          tags: ["Organization"],
        }),
      ),
    )
    .input(deleteOrganizationSchema)
    .output(selectOrganizationSchema.pick({ id: true, name: true }))
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: input.id,
        permission: "organization:delete",
        userId: ctx.session.session.userId,
      })

      const org = await deleteOrganization(
        ctx.db,
        input.id,
        ctx.session.session.userId,
      )
      if (!org) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      // Move the caller's session off the deleted org right away. Requests
      // resolve a stale active org to the default anyway, so a failure here
      // only leaves the stored session behind; the deletion already happened.
      if (
        !ctx.viaApiKey &&
        ctx.session.session.activeOrganizationId === org.id
      ) {
        const next = await resolveActiveOrganizationId(
          ctx.session.session.userId,
        )
        if (next) {
          await auth.api
            .setActiveOrganization({
              body: { organizationId: next },
              headers: ctx.headers,
            })
            .catch((error: unknown) => {
              console.error(
                `Failed to move session off deleted organization ${org.id}:`,
                error,
              )
            })
        }
      }

      // The org's own activity is gone with it, so this is platform-level.
      await logActivity(ctx.db, "organization_deleted", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: { name: org.name },
        organizationId: null,
        referenceId: org.id,
        referenceType: "organization",
      })

      return org
    }),

  deletionBlockers: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/organization/deletion-blockers",
          summary:
            "List what currently prevents the active organization from being deleted",
          tags: ["Organization"],
        }),
      ),
    )
    .output(
      z.object({
        activeInstanceCount: z.number(),
        isActorDefault: z.boolean(),
        strandedMembers: z.array(
          z.object({ id: z.string(), name: z.string() }),
        ),
      }),
    )
    .query(async ({ ctx }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "organization:delete",
        userId: ctx.session.session.userId,
      })

      return findDeletionBlockers(
        ctx.db,
        ctx.organizationId,
        ctx.session.session.userId,
      )
    }),

  get: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/organization",
          summary: "Get the active organization or an organization by ID",
          tags: ["Organization"],
        }),
      ),
    )
    .input(
      z
        .object({
          id: z.string().optional(),
          slug: z.string().optional(),
        })
        .optional(),
    )
    .output(
      selectOrganizationSchema
        .pick({ id: true, logo: true, name: true, slug: true })
        .extend({ createdAt: z.date() }),
    )
    .query(async ({ ctx, input }) => {
      const organizationId = input?.id || ctx.organizationId

      const organization = await ctx.db.query.organization.findFirst({
        columns: {
          createdAt: true,
          id: true,
          logo: true,
          name: true,
          slug: true,
        },
        where: (org, { eq }) =>
          and(
            input?.slug ? eq(org.slug, input.slug) : eq(org.id, organizationId),
            exists(
              ctx.db
                .select({ id: memberTable.id })
                .from(memberTable)
                .where(
                  and(
                    eq(memberTable.organizationId, org.id),
                    eq(memberTable.userId, ctx.session.user.id),
                  ),
                ),
            ),
          ),
      })

      if (!organization) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Organization with ID ${organizationId} not found`,
        })
      }

      return organization
    }),

  getDefault: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/organization/default",
          summary: "Get the default organization for the user",
          tags: ["Organization"],
        }),
      ),
    )
    .output(
      selectOrganizationSchema.pick({
        id: true,
        logo: true,
        name: true,
        slug: true,
      }),
    )
    .query(async ({ ctx }) => {
      const defaultOrgId = await ctx.db.query.user.findFirst({
        columns: { defaultOrganizationId: true },
        where: (user, { eq }) => eq(user.id, ctx.session.user.id),
      })

      if (!defaultOrgId?.defaultOrganizationId) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No default organization found for the user",
        })
      }

      const [org] = await ctx.db
        .select({
          id: organizationTable.id,
          logo: organizationTable.logo,
          name: organizationTable.name,
          slug: organizationTable.slug,
        })
        .from(organizationTable)
        .where(
          and(
            eq(organizationTable.id, defaultOrgId.defaultOrganizationId),
            exists(
              ctx.db
                .select({ id: memberTable.id })
                .from(memberTable)
                .where(
                  and(
                    eq(memberTable.organizationId, organizationTable.id),
                    eq(memberTable.userId, ctx.session.user.id),
                  ),
                ),
            ),
          ),
        )

      if (!org) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No default organization found for the user",
        })
      }

      return org
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/organization/list",
          summary: "List all organizations the user is a member of",
          tags: ["Organization"],
        }),
      ),
    )
    .output(
      z.array(
        selectOrganizationSchema.pick({
          id: true,
          logo: true,
          name: true,
          slug: true,
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const data = await auth.api.listOrganizations({
        headers: ctx.headers,
      })

      return data.map((org) => ({
        id: org.id,
        logo: org.logo ?? null,
        name: org.name,
        slug: org.slug,
      }))
    }),

  resourceSummary: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/organization/resource-summary",
          summary: "Get a summary of resources for the active organization",
          tags: ["Organization"],
        }),
      ),
    )
    .output(
      z.object({
        // `null` means the caller is not allowed to see that number.
        apiKeyCount: z.number(),
        firewallRuleCount: z.number().nullable(),
        instanceCount: z.number().nullable(),
        memberCount: z.number().nullable(),
        networkCount: z.number().nullable(),
        primaryIpCount: z.number().nullable(),
        securityGroupCount: z.number().nullable(),
        snapshotCount: z.number().nullable(),
        sshKeyCount: z.number().nullable(),
      }),
    )
    .query(async ({ ctx }) => {
      const userId = ctx.session.session.userId

      const access = await loadAccessInput({
        organizationId: ctx.organizationId,
        userId,
      })
      if (!access) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      const allInstanceIds = (
        await ctx.db.query.instanceTable.findMany({
          columns: { id: true },
          where: and(
            eq(instanceTable.organizationId, ctx.organizationId),
            isNull(instanceTable.deletedAt),
          ),
        })
      ).map((i) => i.id)

      // Counts only cover what the caller may see, so they can not be used to
      // learn about instances hidden from them.
      // Pass the narrowed access input explicitly because TypeScript still sees
      // the captured `access` as nullable inside `idsFor`.
      function idsFor(input: AccessInput, permission: PermissionKey) {
        const filter = instanceFilter(input, permission)
        return filter.kind === "some"
          ? allInstanceIds.filter((id) => filter.ids.includes(id))
          : allInstanceIds.filter((id) => !filter.exceptIds.includes(id))
      }

      const visibleInstanceIds = idsFor(access, "instance:read")
      const firewallInstanceIds = idsFor(access, "firewall:read").filter((id) =>
        visibleInstanceIds.includes(id),
      )
      const seeAllKeys = can(access, "apiKey:read")
      const seeSecurityGroups = can(access, "securityGroup:read")
      const seeSshKeys = can(access, "sshKey:read")
      const seeFirewall = firewallInstanceIds.length > 0

      const zero = [{ count: 0 }]

      const [
        apiKeyCount,
        firewallRuleCount,
        memberCount,
        networkCount,
        primaryIpCount,
        securityGroupCount,
        sshKeyCount,
      ] = await Promise.all([
        ctx.db
          .select({ count: count() })
          .from(apikey)
          .leftJoin(
            apiKeyCreatorTable,
            eq(apiKeyCreatorTable.apiKeyId, apikey.id),
          )
          .where(
            and(
              eq(apikey.referenceId, ctx.organizationId),
              eq(apikey.configId, GLOBAL_API_KEY_CONFIG_ID),
              seeAllKeys ? undefined : eq(apiKeyCreatorTable.userId, userId),
            ),
          ),
        firewallInstanceIds.length === 0
          ? zero
          : ctx.db
              .select({ count: count() })
              .from(instanceFirewallRuleTable)
              .where(
                inArray(
                  instanceFirewallRuleTable.instanceId,
                  firewallInstanceIds,
                ),
              ),
        ctx.db
          .select({ count: count() })
          .from(organizationMemberTable)
          .where(
            eq(organizationMemberTable.organizationId, ctx.organizationId),
          ),
        ctx.db.select({ count: count() }).from(networkTable),
        visibleInstanceIds.length === 0
          ? zero
          : ctx.db
              .select({ count: count() })
              .from(ipAllocationTable)
              .where(inArray(ipAllocationTable.instanceId, visibleInstanceIds)),
        seeSecurityGroups
          ? ctx.db
              .select({ count: count() })
              .from(securityGroupTable)
              .where(eq(securityGroupTable.organizationId, ctx.organizationId))
          : null,
        seeSshKeys
          ? ctx.db
              .select({ count: count() })
              .from(sshKeyTable)
              .where(eq(sshKeyTable.organizationId, ctx.organizationId))
          : null,
      ])

      return {
        apiKeyCount: apiKeyCount[0]?.count ?? 0,
        firewallRuleCount: seeFirewall
          ? (firewallRuleCount[0]?.count ?? 0)
          : null,
        instanceCount: visibleInstanceIds.length,
        memberCount: memberCount[0]?.count ?? 0,
        networkCount: networkCount[0]?.count ?? 0,
        primaryIpCount: primaryIpCount[0]?.count ?? 0,
        securityGroupCount: securityGroupCount
          ? (securityGroupCount[0]?.count ?? 0)
          : null,
        snapshotCount: 0,
        sshKeyCount: sshKeyCount ? (sshKeyCount[0]?.count ?? 0) : null,
      }
    }),

  setDefault: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/organization/default/set",
          summary: "Set the default organization for the user",
          tags: ["Organization"],
        }),
      ),
    )
    .input(
      z.object({
        organizationId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const org = await ctx.db.query.organization.findFirst({
        columns: { id: true },
        where: (org, { eq }) =>
          and(
            eq(org.id, input.organizationId),
            exists(
              ctx.db
                .select({ id: memberTable.id })
                .from(memberTable)
                .where(
                  and(
                    eq(memberTable.organizationId, org.id),
                    eq(memberTable.userId, ctx.session.user.id),
                  ),
                ),
            ),
          ),
      })

      if (!org) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      await ctx.db
        .update(userTable)
        .set({ defaultOrganizationId: input.organizationId })
        .where(eq(userTable.id, ctx.session.user.id))
    }),

  update: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PATCH",
          path: "/organization/update",
          summary: "Update an organization",
          tags: ["Organization"],
        }),
      ),
    )
    .input(updateOrganizationSchema)
    .output(
      selectOrganizationSchema.pick({
        id: true,
        logo: true,
        name: true,
        slug: true,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: input.id,
        permission: "organization:update",
        userId: ctx.session.session.userId,
      })

      const org = await ctx.db.query.organization.findFirst({
        columns: { id: true, logo: true, name: true, slug: true },
        where: (o, { eq }) => eq(o.id, input.id),
      })
      if (!org) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      const name = input.name ?? org.name
      // `undefined` keeps the logo, `null` or "" clears it.
      const logo = input.logo === undefined ? org.logo : input.logo || null
      if (name === org.name && logo === org.logo) return org

      const [updated] = await ctx.db
        .update(organizationTable)
        .set({ logo, name })
        .where(eq(organizationTable.id, org.id))
        .returning({
          id: organizationTable.id,
          logo: organizationTable.logo,
          name: organizationTable.name,
          slug: organizationTable.slug,
        })
      if (!updated) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Organization not found",
        })
      }

      const actor = {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user" as const,
        channel: "api" as const,
        organizationId: org.id,
        referenceId: org.id,
        referenceType: "organization" as const,
      }
      if (name !== org.name) {
        await logActivity(ctx.db, "organization_renamed", {
          ...actor,
          metadata: { from: org.name, to: name },
        })
      }
      if (logo !== org.logo) {
        await logActivity(ctx.db, "organization_logo_updated", {
          ...actor,
          metadata: { removed: logo === null },
        })
      }

      return updated
    }),
})
