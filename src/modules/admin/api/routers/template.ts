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
import { proxmoxTemplateStateSchema } from "../../schemas/starter"
import type { ProxmoxTemplateState } from "../../schemas/starter"
import {
  imageUrlSchema,
  templateBuildSchema,
} from "../../schemas/template-build"
import { templateReleaseInputSchema } from "../../schemas/template-release"
import { getProxmoxTemplateState } from "../../services/proxmox-template"
import {
  failLostBuilds,
  hasActiveBuild,
  latestBuilds,
  suggestNewTemplateVmid,
  toTemplateBuild,
} from "../../services/template-build"
import { ensureTemplateRelease } from "../../services/template-release"
import { adminOsCategoryRouter } from "./os-category"
import { adminOsFamilyRouter } from "./os-family"
import { adminTemplateBuildRouter } from "./template-build"

const proxmox = getProxmoxClient()
const [TEMPLATE_VMID_MIN, TEMPLATE_VMID_MAX] =
  env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

export const templateInputSchema = z.object({
  cloudInitEnabled: z.boolean(),
  imageUrl: imageUrlSchema.nullable(),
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

export const templateCreateInputSchema = templateInputSchema
  .extend({
    newRelease: templateReleaseInputSchema.nullish(),
    releaseId: z.string().min(1).nullable(),
  })
  .refine((v) => (v.releaseId === null) !== !v.newRelease, {
    message: "Pick a release or create one",
    path: ["releaseId"],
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
 * An active template has to be a template in Proxmox, otherwise provisioning
 * would fail with a far less helpful error. An inactive
 * (or deprecated) one may point at a free VMID, to be built or created there
 * before it is activated. A VMID held by a regular VM is always refused.
 */
async function assertProxmoxTemplate(
  vmid: number,
  template: { imageUrl: string | null; status: string },
) {
  const state = await getProxmoxTemplateState(vmid)
  if (state === "vm") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `VM ${vmid} exists but is not a template`,
    })
  }
  if (state === "missing" && template.status === "active") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: template.imageUrl
        ? `No template ${vmid} in Proxmox yet. Save it as inactive and build it from its image first.`
        : `No template ${vmid} on node ${env.PROXMOX_NODE}. Save it as inactive until the template exists.`,
    })
  }
  return state
}

async function assertNotBuilding(db: DB, id: string) {
  if (await hasActiveBuild(db, id)) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This template is being built. Wait for the build to finish.",
    })
  }
}

async function proxmoxStates(): Promise<Map<number, boolean> | null> {
  try {
    const resources = await proxmox.cluster.resources.$get({ type: "vm" })
    return new Map(
      resources.flatMap((vm) =>
        typeof vm.vmid === "number" && vm.node === env.PROXMOX_NODE
          ? [[vm.vmid, !!vm.template] as const]
          : [],
      ),
    )
  } catch {
    return null
  }
}

function proxmoxStateOf(
  states: Map<number, boolean> | null,
  vmid: number,
): ProxmoxTemplateState {
  if (!states) return "unknown"
  if (!states.has(vmid)) return "missing"
  return states.get(vmid) ? "template" : "vm"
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
  build: adminTemplateBuildRouter,

  category: adminOsCategoryRouter,

  create: adminProcedure
    .input(templateCreateInputSchema)
    .output(
      z.object({
        id: z.string(),
        proxmox: proxmoxTemplateStateSchema.exclude(["unknown", "vm"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const proxmox = await assertProxmoxTemplate(input.pveVmid, input)
      const { newRelease, releaseId, ...values } = input
      const actor = adminActor(ctx)

      // A new family/release only exists if its template does.
      const template = await ctx.db.transaction(async (tx) => {
        const release =
          releaseId ??
          (newRelease
            ? await ensureTemplateRelease(tx, newRelease, actor)
            : null)
        if (!release) throw new Error("Unreachable: no release")

        const [created] = await tx
          .insert(operatingSystemTable)
          .values({ ...values, id: randomUUID(), releaseId: release })
          .returning()
          .catch(uniqueConflict)

        await logActivity(tx, "template_created", {
          ...actor,
          metadata: { name: created.name },
          referenceId: created.id,
          referenceType: "platform",
        })
        return created
      })

      return { id: template.id, proxmox }
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertNotBuilding(ctx.db, input.id)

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
        selectOperatingSystemSchema.extend({
          build: templateBuildSchema.nullable(),
          imageUrl: z.string().nullable(),
          instanceCount: z.number(),
          proxmox: proxmoxTemplateStateSchema,
        }),
      ),
    )
    .query(async ({ ctx }) => {
      await failLostBuilds(ctx.db)
      const [templates, usage, builds, states] = await Promise.all([
        ctx.db.query.operatingSystemTable.findMany({
          orderBy: (os, { asc }) => asc(os.name),
          with: operatingSystemWith,
        }),
        ctx.db
          .select({ count: count(), id: instanceTable.operatingSystemId })
          .from(instanceTable)
          .where(isNull(instanceTable.deletedAt))
          .groupBy(instanceTable.operatingSystemId),
        latestBuilds(ctx.db),
        proxmoxStates(),
      ])

      const confirmed = await Promise.all(
        templates.map(async (template) => {
          const listed = proxmoxStateOf(states, template.pveVmid)
          if (listed === "template" || listed === "unknown") return listed
          return await getProxmoxTemplateState(template.pveVmid).catch(
            () => listed,
          )
        }),
      )

      return templates.map((template, index) => {
        const build = builds.get(template.id)
        return {
          ...template,
          build: build ? toTemplateBuild(build) : null,
          instanceCount: usage.find((u) => u.id === template.id)?.count ?? 0,
          proxmox: confirmed[index] ?? "unknown",
        }
      })
    }),

  nextVmid: adminProcedure
    .output(
      z.object({
        proxmoxChecked: z.boolean(),
        vmid: z.number().nullable(),
      }),
    )
    .query(async ({ ctx }) => {
      return await suggestNewTemplateVmid(ctx.db)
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

      const next = {
        imageUrl:
          values.imageUrl === undefined ? existing.imageUrl : values.imageUrl,
        pveVmid: values.pveVmid ?? existing.pveVmid,
        status: values.status ?? existing.status,
      }
      const vmidChanged = next.pveVmid !== existing.pveVmid
      const activating =
        next.status === "active" && existing.status !== "active"

      if (vmidChanged) await assertNotBuilding(ctx.db, id)
      if (vmidChanged || activating) {
        await assertProxmoxTemplate(next.pveVmid, next)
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
