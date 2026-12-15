import { TRPCError } from "@trpc/server"
import { count, eq, isNull } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { env } from "@/env"
import { getProxmoxClient } from "@/lib/proxmox"
import { logActivity } from "@/modules/activity/services/activity"
import {
  operatingSystemWith,
  selectOperatingSystemFamilySchema,
  selectOperatingSystemSchema,
} from "@/modules/catalog/schemas/operating-system"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  instanceTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
  operatingSystemStatusEnum,
  operatingSystemTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { isUniqueConstraintError } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"
import { getProxmoxTemplateState } from "../../services/proxmox-template"
import { adminOsCategoryRouter } from "./os-category"
import { adminOsFamilyRouter } from "./os-family"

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
  codename: z.string().trim().max(60).nullable(),
  familyId: z.string().min(1),
  isLts: z.boolean(),
  version: z.string().trim().min(1).max(20),
})

const releaseRowSchema = z.object({
  codename: z.string().nullable(),
  family: selectOperatingSystemFamilySchema,
  familyId: z.string(),
  id: z.string(),
  isLts: z.boolean(),
  templateCount: z.number(),
  version: z.string(),
})

async function familyName(db: DB, familyId: string) {
  const [family] = await db
    .select({ name: operatingSystemFamilyTable.name })
    .from(operatingSystemFamilyTable)
    .where(eq(operatingSystemFamilyTable.id, familyId))
  if (!family) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That family doesn't exist",
    })
  }
  return family.name
}

async function releaseLabel(
  db: DB,
  release: { familyId: string; version: string },
) {
  return `${await familyName(db, release.familyId)} ${release.version}`
}

/**
 * The VMID has to be a template in Proxmox, otherwise provisioning would fail
 * later at clone time with a far less helpful error.
 */
async function assertProxmoxTemplate(vmid: number) {
  const state = await getProxmoxTemplateState(vmid)
  if (state === "vm") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `VM ${vmid} exists but is not a template`,
    })
  }
  if (state === "missing") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `No VM ${vmid} on node ${env.PROXMOX_NODE}`,
    })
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
  if (isUniqueConstraintError(error, "os_release_family_id_version_uniq")) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This family and version already exist",
    })
  }
  throw error
}

export const adminTemplateRouter = createTRPCRouter({
  category: adminOsCategoryRouter,

  create: adminProcedure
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

  family: adminOsFamilyRouter,

  list: adminProcedure
    .output(
      z.array(
        selectOperatingSystemSchema.extend({ instanceCount: z.number() }),
      ),
    )
    .query(async ({ ctx }) => {
      const [templates, usage] = await Promise.all([
        ctx.db.query.operatingSystemTable.findMany({
          orderBy: (os, { asc }) => asc(os.name),
          with: operatingSystemWith,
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
      .input(releaseInputSchema)
      .output(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const name = await releaseLabel(ctx.db, input)
        const [release] = await ctx.db
          .insert(operatingSystemReleaseTable)
          .values({ ...input, id: randomUUID() })
          .returning()
          .catch(uniqueConflict)

        await logActivity(ctx.db, "os_release_created", {
          ...adminActor(ctx),
          metadata: { name },
          referenceId: release.id,
          referenceType: "platform",
        })

        return { id: release.id }
      }),

    delete: adminProcedure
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
          metadata: { name: await releaseLabel(ctx.db, release) },
          referenceId: release.id,
          referenceType: "platform",
        })

        return { id: release.id }
      }),

    list: adminProcedure
      .output(z.array(releaseRowSchema))
      .query(async ({ ctx }) => {
        const [releases, usage] = await Promise.all([
          ctx.db.query.operatingSystemReleaseTable.findMany({
            with: { family: { with: { category: true } } },
          }),
          ctx.db
            .select({ count: count(), id: operatingSystemTable.releaseId })
            .from(operatingSystemTable)
            .groupBy(operatingSystemTable.releaseId),
        ])

        return releases
          .toSorted(
            (a, b) =>
              a.family.name.localeCompare(b.family.name) ||
              b.version.localeCompare(a.version, undefined, { numeric: true }),
          )
          .map((release) => ({
            codename: release.codename,
            family: release.family,
            familyId: release.familyId,
            id: release.id,
            isLts: release.isLts,
            templateCount: usage.find((u) => u.id === release.id)?.count ?? 0,
            version: release.version,
          }))
      }),

    update: adminProcedure
      .input(releaseInputSchema.partial().extend({ id: z.string() }))
      .output(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...values } = input
        if (values.familyId) await familyName(ctx.db, values.familyId)

        const [release] = await ctx.db
          .update(operatingSystemReleaseTable)
          .set(values)
          .where(eq(operatingSystemReleaseTable.id, id))
          .returning()
          .catch(uniqueConflict)
        if (!release) notFound("Release")

        await logActivity(ctx.db, "os_release_updated", {
          ...adminActor(ctx),
          metadata: { name: await releaseLabel(ctx.db, release) },
          referenceId: release.id,
          referenceType: "platform",
        })

        return { id: release.id }
      }),
  }),

  update: adminProcedure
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
