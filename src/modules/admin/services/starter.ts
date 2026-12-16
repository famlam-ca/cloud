import { TRPCError } from "@trpc/server"
import { and, eq, or } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import { env } from "@/env"
import {
  networkTable,
  operatingSystemCategoryTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
  operatingSystemTable,
  resourcePlanTable,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

import type {
  ProxmoxTemplateState,
  StarterSeedInput,
  StarterSeedResult,
} from "../schemas/starter"
import {
  STARTER_CATEGORY,
  STARTER_PLANS,
  STARTER_TEMPLATES,
  parseSubnet,
} from "../schemas/starter"
import { getProxmoxTemplateState } from "./proxmox-template"

/**
 * Adds the starter catalog: the chosen OS templates, the starter plans and
 * the cloud network.
 *
 * * A template is active only if its VMID is a template in Proxmox right now;
 * * otherwise it is added inactive, to be activated once the template exists.
 */
export async function seedStarterCatalog(
  db: DB,
  input: StarterSeedInput,
): Promise<StarterSeedResult> {
  const chosen = input.templates.map((choice) => {
    const template = STARTER_TEMPLATES.find((t) => t.slug === choice.slug)
    if (!template) throw new Error(`Unknown starter template ${choice.slug}`)
    return { ...template, pveVmid: choice.pveVmid }
  })

  const states = await Promise.all(
    chosen.map(async (t): Promise<ProxmoxTemplateState> => {
      try {
        return await getProxmoxTemplateState(t.pveVmid)
      } catch {
        return "unknown"
      }
    }),
  )

  const taken = chosen.find((_, i) => states[i] === "vm")
  if (taken) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `VMID ${taken.pveVmid} is a VM in Proxmox, not a template. Pick another VMID for ${taken.name}.`,
    })
  }

  return await db.transaction(async (tx) => {
    const templates: StarterSeedResult["templates"] = []

    if (chosen.length > 0) {
      await tx
        .insert(operatingSystemCategoryTable)
        .values({ ...STARTER_CATEGORY, id: randomUUID() })
        .onConflictDoNothing()
      const [linux] = await tx
        .select({ id: operatingSystemCategoryTable.id })
        .from(operatingSystemCategoryTable)
        .where(
          or(
            eq(operatingSystemCategoryTable.slug, STARTER_CATEGORY.slug),
            eq(operatingSystemCategoryTable.name, STARTER_CATEGORY.name),
          ),
        )
      if (!linux) throw new Error("The Linux category could not be created")

      for (const [index, template] of chosen.entries()) {
        await tx
          .insert(operatingSystemFamilyTable)
          .values({
            ...template.family,
            categoryId: linux.id,
            id: randomUUID(),
          })
          .onConflictDoNothing()
        const [family] = await tx
          .select({ id: operatingSystemFamilyTable.id })
          .from(operatingSystemFamilyTable)
          .where(eq(operatingSystemFamilyTable.slug, template.family.slug))
        if (!family) {
          throw new Error(
            `The ${template.family.name} family could not be created`,
          )
        }

        await tx
          .insert(operatingSystemReleaseTable)
          .values({
            codename: template.codename,
            familyId: family.id,
            id: randomUUID(),
            isLts: template.isLts,
            version: template.version,
          })
          .onConflictDoNothing()
        const [release] = await tx
          .select({ id: operatingSystemReleaseTable.id })
          .from(operatingSystemReleaseTable)
          .where(
            and(
              eq(operatingSystemReleaseTable.familyId, family.id),
              eq(operatingSystemReleaseTable.version, template.version),
            ),
          )
        if (!release) {
          throw new Error(`The ${template.name} release could not be created`)
        }

        const proxmox = states[index] ?? "unknown"
        const status = proxmox === "template" ? "active" : "inactive"
        const created = await tx
          .insert(operatingSystemTable)
          .values({
            cloudInitEnabled: true,
            id: randomUUID(),
            imageUrl: template.imageUrl,
            name: template.name,
            pveVmid: template.pveVmid,
            releaseId: release.id,
            slug: template.slug,
            status,
          })
          .onConflictDoNothing()
          .returning({ id: operatingSystemTable.id })

        templates.push({
          created: created.length > 0,
          id: created[0]?.id ?? null,
          name: template.name,
          proxmox,
          pveVmid: template.pveVmid,
          slug: template.slug,
          status,
        })
      }
    }

    const plans = await tx
      .insert(resourcePlanTable)
      .values(
        STARTER_PLANS.map((plan) => ({
          ...plan,
          id: randomUUID(),
          status: "active" as const,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: resourcePlanTable.id })

    let networkCreated = false
    if (input.network) {
      const { address, prefix } = parseSubnet(input.network.subnet)
      const network = await tx
        .insert(networkTable)
        .values({
          cidr: prefix,
          dhcpEnabled: true,
          dnsServers: input.network.dnsServers,
          gateway: input.network.gateway,
          id: randomUUID(),
          name: input.network.name,
          network: address,
          vlanId: Number(env.OPNSENSE_CLOUD_NETWORK_VLAN_ID),
        })
        .onConflictDoNothing()
        .returning({ id: networkTable.id })
      networkCreated = network.length > 0
    }

    return {
      network: { created: networkCreated },
      plans: { created: plans.length, total: STARTER_PLANS.length },
      templates,
    }
  })
}
