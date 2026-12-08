import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { count, eq, isNull } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { env } from "@/env"
import { getProxmoxClient, isProxmoxNotFoundError } from "@/lib/proxmox"
import { logActivity } from "@/modules/activity/services/activity"
import {
  selectOperatingSystemCategorySchema,
  selectOperatingSystemSchema,
} from "@/modules/catalog/schemas/operating-system"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  instanceTable,
  operatingSystemFamilyEnum,
  operatingSystemReleaseTable,
  operatingSystemStatusEnum,
  operatingSystemTable,
} from "@/server/db/schema"
import { isUniqueConstraintError } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"

const proxmox = getProxmoxClient()
const [TEMPLATE_VMID_MIN, TEMPLATE_VMID_MAX] =
  env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

export const templateInputSchema = z.object({
  cloudInitEnabled: z.boolean(),
  name: z.string().trim().min(1).max(60),
  pveVmid: z.int().min(TEMPLATE_VMID_MIN).max(TEMPLATE_VMID_MAX),
  releaseId: z.string().min(1),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(
      /^[a-z0-9]+([.-][a-z0-9]+)*$/,
      "Lowercase letters, digits, dots and dashes",
    ),
  status: z.enum(operatingSystemStatusEnum.enumValues),
})

export const releaseInputSchema = z.object({
  categoryId: z.string().min(1),
  codename: z.string().trim().max(60).nullable(),
  family: z.enum(operatingSystemFamilyEnum.enumValues),
  isLts: z.boolean(),
  version: z.string().trim().min(1).max(20),
})

const releaseRowSchema = z.object({
  category: selectOperatingSystemCategorySchema,
  categoryId: z.string(),
  codename: z.string().nullable(),
  family: z.enum(operatingSystemFamilyEnum.enumValues),
  id: z.string(),
  isLts: z.boolean(),
  templateCount: z.number(),
  version: z.string(),
})

function releaseLabel(release: { family: string; version: string }) {
  return `${release.family} ${release.version}`
}

/**
 * The VMID has to be a template in Proxmox, otherwise provisioning would fail
 * later at clone time with a far less helpful error.
 */
async function assertProxmoxTemplate(vmid: number) {
  try {
    const config = await proxmox.nodes
      .$(env.PROXMOX_NODE)
      .qemu.$(vmid)
      .config.$get()

    if (!config.template) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `VM ${vmid} exists but is not a template`,
      })
    }
  } catch (error) {
    if (error instanceof TRPCError) throw error
    if (isProxmoxNotFoundError(error)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `No VM ${vmid} on node ${env.PROXMOX_NODE}`,
      })
    }
    throw error
  }
}

function uniqueConflict(error: unknown): never {
  if (
    isUniqueConstraintError(error, "operating_system_slug_unique") ||
    isUniqueConstraintError(error, "operating_system_pve_vmid_unique")
  ) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Another template already uses this slug or VMID",
    })
  }
  if (isUniqueConstraintError(error, "os_release_family_version_uniq")) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This family and version already exist",
    })
  }
  throw error
}

export const adminTemplateRouter = createTRPCRouter({
  categories: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/template/categories",
          summary: "List operating system categories",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(selectOperatingSystemCategorySchema))
    .query(async ({ ctx }) => {
      return await ctx.db.query.operatingSystemCategoryTable.findMany({
        orderBy: (c, { asc }) => asc(c.name),
      })
    }),

  create: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/template",
          summary: "Register a Proxmox template as an operating system",
          tags: ["Admin"],
        }),
      ),
    )
    .input(templateInputSchema)
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertProxmoxTemplate(input.pveVmid)

      const [template] = await ctx.db
        .insert(operatingSystemTable)
        .values({ ...input, id: randomUUID() })
        .returning()
        .catch(uniqueConflict)

      await logActivity(ctx.db, "template_created", {
        ...adminActor(ctx),
        metadata: { name: template.name },
        referenceId: template.id,
        referenceType: "platform",
      })

      return { id: template.id }
    }),

  delete: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/admin/template/{id}",
          summary: "Delete a template no instance has used",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const used = await ctx.db.$count(
        instanceTable,
        eq(instanceTable.operatingSystemId, input.id),
      )
      if (used > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Instances have used this template. Mark it deprecated or inactive instead.",
        })
      }

      const [template] = await ctx.db
        .delete(operatingSystemTable)
        .where(eq(operatingSystemTable.id, input.id))
        .returning()
      if (!template) notFound("Template")

      await logActivity(ctx.db, "template_deleted", {
        ...adminActor(ctx),
        metadata: { name: template.name },
        referenceId: template.id,
        referenceType: "platform",
      })

      return { id: template.id }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/template/list",
          summary: "List templates with their release and usage",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        selectOperatingSystemSchema.extend({ instanceCount: z.number() }),
      ),
    )
    .query(async ({ ctx }) => {
      const [templates, usage] = await Promise.all([
        ctx.db.query.operatingSystemTable.findMany({
          orderBy: (os, { asc }) => asc(os.name),
          with: { release: { with: { category: true } } },
        }),
        ctx.db
          .select({ count: count(), id: instanceTable.operatingSystemId })
          .from(instanceTable)
          .where(isNull(instanceTable.deletedAt))
          .groupBy(instanceTable.operatingSystemId),
      ])

      return templates.map((template) => ({
        ...template,
        instanceCount: usage.find((u) => u.id === template.id)?.count ?? 0,
      }))
    }),

  proxmoxTemplates: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/template/proxmox",
          summary: "Templates found in Proxmox within the template VMID range",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        range: z.tuple([z.number(), z.number()]),
        templates: z.array(
          z.object({
            name: z.string().nullable(),
            node: z.string().nullable(),
            registeredAs: z.string().nullable(),
            vmid: z.number(),
          }),
        ),
      }),
    )
    .query(async ({ ctx }) => {
      const [resources, registered] = await Promise.all([
        proxmox.cluster.resources.$get({ type: "vm" }),
        ctx.db
          .select({
            name: operatingSystemTable.name,
            vmid: operatingSystemTable.pveVmid,
          })
          .from(operatingSystemTable),
      ])

      const templates = resources
        .filter(
          (vm) =>
            typeof vm.vmid === "number" &&
            !!vm.template &&
            vm.vmid >= TEMPLATE_VMID_MIN &&
            vm.vmid <= TEMPLATE_VMID_MAX,
        )
        .map((vm) => ({
          name: vm.name ?? null,
          node: vm.node ?? null,
          registeredAs:
            registered.find((r) => r.vmid === vm.vmid)?.name ?? null,
          vmid: vm.vmid as number,
        }))
        .toSorted((a, b) => a.vmid - b.vmid)

      return {
        range: [TEMPLATE_VMID_MIN, TEMPLATE_VMID_MAX] as [number, number],
        templates,
      }
    }),

  release: createTRPCRouter({
    create: adminProcedure
      .meta(
        toTRPCMeta(
          openapi({
            method: "POST",
            path: "/admin/template/release",
            summary: "Add an operating system release",
            tags: ["Admin"],
          }),
        ),
      )
      .input(releaseInputSchema)
      .output(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const [release] = await ctx.db
          .insert(operatingSystemReleaseTable)
          .values({ ...input, id: randomUUID() })
          .returning()
          .catch(uniqueConflict)

        await logActivity(ctx.db, "os_release_created", {
          ...adminActor(ctx),
          metadata: { name: releaseLabel(release) },
          referenceId: release.id,
          referenceType: "platform",
        })

        return { id: release.id }
      }),

    delete: adminProcedure
      .meta(
        toTRPCMeta(
          openapi({
            method: "DELETE",
            path: "/admin/template/release/{id}",
            summary: "Delete a release no template uses",
            tags: ["Admin"],
          }),
        ),
      )
      .input(z.object({ id: z.string() }))
      .output(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const used = await ctx.db.$count(
          operatingSystemTable,
          eq(operatingSystemTable.releaseId, input.id),
        )
        if (used > 0) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Templates still use this release",
          })
        }

        const [release] = await ctx.db
          .delete(operatingSystemReleaseTable)
          .where(eq(operatingSystemReleaseTable.id, input.id))
          .returning()
        if (!release) notFound("Release")

        await logActivity(ctx.db, "os_release_deleted", {
          ...adminActor(ctx),
          metadata: { name: releaseLabel(release) },
          referenceId: release.id,
          referenceType: "platform",
        })

        return { id: release.id }
      }),

    list: adminProcedure
      .meta(
        toTRPCMeta(
          openapi({
            method: "GET",
            path: "/admin/template/release/list",
            summary: "List operating system releases",
            tags: ["Admin"],
          }),
        ),
      )
      .output(z.array(releaseRowSchema))
      .query(async ({ ctx }) => {
        const [releases, usage] = await Promise.all([
          ctx.db.query.operatingSystemReleaseTable.findMany({
            orderBy: (r, { asc }) => [asc(r.family), asc(r.version)],
            with: { category: true },
          }),
          ctx.db
            .select({ count: count(), id: operatingSystemTable.releaseId })
            .from(operatingSystemTable)
            .groupBy(operatingSystemTable.releaseId),
        ])

        return releases.map((release) => ({
          category: release.category,
          categoryId: release.categoryId,
          codename: release.codename,
          family: release.family,
          id: release.id,
          isLts: release.isLts,
          templateCount: usage.find((u) => u.id === release.id)?.count ?? 0,
          version: release.version,
        }))
      }),

    update: adminProcedure
      .meta(
        toTRPCMeta(
          openapi({
            method: "PUT",
            path: "/admin/template/release/{id}",
            summary: "Update an operating system release",
            tags: ["Admin"],
          }),
        ),
      )
      .input(releaseInputSchema.partial().extend({ id: z.string() }))
      .output(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...values } = input
        const [release] = await ctx.db
          .update(operatingSystemReleaseTable)
          .set(values)
          .where(eq(operatingSystemReleaseTable.id, id))
          .returning()
          .catch(uniqueConflict)
        if (!release) notFound("Release")

        await logActivity(ctx.db, "os_release_updated", {
          ...adminActor(ctx),
          metadata: { name: releaseLabel(release) },
          referenceId: release.id,
          referenceType: "platform",
        })

        return { id: release.id }
      }),
  }),

  update: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/admin/template/{id}",
          summary: "Update a template",
          tags: ["Admin"],
        }),
      ),
    )
    .input(templateInputSchema.partial().extend({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...values } = input

      const existing = await ctx.db.query.operatingSystemTable.findFirst({
        where: (os, { eq }) => eq(os.id, id),
      })
      if (!existing) notFound("Template")

      if (values.pveVmid !== undefined && values.pveVmid !== existing.pveVmid) {
        await assertProxmoxTemplate(values.pveVmid)
      }

      const [template] = await ctx.db
        .update(operatingSystemTable)
        .set(values)
        .where(eq(operatingSystemTable.id, id))
        .returning()
        .catch(uniqueConflict)
      if (!template) notFound("Template")

      await logActivity(ctx.db, "template_updated", {
        ...adminActor(ctx),
        metadata: { name: template.name },
        referenceId: template.id,
        referenceType: "platform",
      })

      return { id: template.id }
    }),
})
