import { eq } from "drizzle-orm"
import * as z from "zod"

import { env } from "@/env"
import { opnsenseClient } from "@/lib/opnsense"
import { getProxmoxClient } from "@/lib/proxmox"
import type { Subnet } from "@/modules/networking/schemas/opnsense"
import { filterSubnetForVLAN } from "@/modules/networking/services/network"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  networkTable,
  operatingSystemTable,
  resourcePlanTable,
} from "@/server/db/schema"

import type { StarterContext } from "../../schemas/starter"
import {
  starterContextSchema,
  starterSeedInputSchema,
  starterSeedResultSchema,
} from "../../schemas/starter"
import { seedStarterCatalog } from "../../services/starter"

const [TEMPLATE_VMID_MIN, TEMPLATE_VMID_MAX] =
  env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function splitList(value: string | undefined) {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

/** The cloud network as Kea on OPNsense describes it, to prefill the form. */
async function suggestNetwork(): Promise<{
  error: string | null
  suggested: StarterContext["network"]["suggested"]
}> {
  try {
    const response = await opnsenseClient.get("/kea/dhcpv4/search_subnet")
    const subnet: Subnet = filterSubnetForVLAN(response.data.rows)
    const gateway = subnet["option_data.routers"] ?? ""
    const dnsServers = splitList(subnet["option_data.domain_name_servers"])

    return {
      error: null,
      suggested: {
        dnsServers: dnsServers.length > 0 || !gateway ? dnsServers : [gateway],
        gateway,
        name: subnet.description?.trim() || "Cloud network",
        subnet: subnet.subnet,
      },
    }
  } catch (error) {
    return {
      error: errorMessage(error, "OPNsense is unreachable"),
      suggested: {
        dnsServers: [],
        gateway: "",
        name: "Cloud network",
        subnet: "",
      },
    }
  }
}

async function proxmoxVms(): Promise<{
  error: string | null
  vms: StarterContext["proxmox"]["vms"]
}> {
  try {
    const resources = await getProxmoxClient().cluster.resources.$get({
      type: "vm",
    })
    const vms = resources
      .filter(
        (vm) =>
          typeof vm.vmid === "number" &&
          vm.node === env.PROXMOX_NODE &&
          vm.vmid >= TEMPLATE_VMID_MIN &&
          vm.vmid <= TEMPLATE_VMID_MAX,
      )
      .map((vm) => ({
        name: vm.name ?? null,
        template: !!vm.template,
        vmid: vm.vmid as number,
      }))
    return { error: null, vms }
  } catch (error) {
    return { error: errorMessage(error, "Proxmox is unreachable"), vms: [] }
  }
}

/**
 * First-time setup of a fresh deployment. Only offered while the catalog is
 * empty; see `seedStarterCatalog` for what it adds.
 */
export const adminSetupRouter = createTRPCRouter({
  seed: adminProcedure
    .input(starterSeedInputSchema)
    .output(starterSeedResultSchema)
    .mutation(async ({ ctx, input }) => {
      return await seedStarterCatalog(ctx.db, input)
    }),

  starter: adminProcedure
    .output(starterContextSchema)
    .query(async ({ ctx }) => {
      const vlanId = Number(env.OPNSENSE_CLOUD_NETWORK_VLAN_ID)
      const [existing, network, proxmox] = await Promise.all([
        ctx.db.query.networkTable.findFirst({
          columns: { cidr: true, name: true, network: true },
          where: eq(networkTable.vlanId, vlanId),
        }),
        suggestNetwork(),
        proxmoxVms(),
      ])

      return {
        network: { ...network, existing: existing ?? null, vlanId },
        proxmox: {
          ...proxmox,
          node: env.PROXMOX_NODE,
          pool: env.PROXMOX_POOL,
        },
      }
    }),

  status: adminProcedure
    .output(z.object({ needed: z.boolean() }))
    .query(async ({ ctx }) => {
      const [templates, plans] = await Promise.all([
        ctx.db.$count(operatingSystemTable),
        ctx.db.$count(resourcePlanTable),
      ])
      return { needed: templates === 0 && plans === 0 }
    }),
})
