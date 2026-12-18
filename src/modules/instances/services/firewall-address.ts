import { and, eq, isNull, notInArray } from "drizzle-orm"
import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import {
  isProxmoxAlreadyExistsError,
  isProxmoxNotFoundError,
} from "@/lib/proxmox"
import {
  ensureOrgIpset,
  orgIpsetName,
} from "@/modules/instances/services/firewall"
import { db } from "@/server/db"
import { instanceTable, ipAllocationTable } from "@/server/db/schema"

const PROXMOX_DEFAULT_NODE = env.PROXMOX_NODE

/** Proxmox applies the set with this name to the VM's first network card. */
const IP_FILTER_NAME = "ipfilter-net0"

interface Address {
  hostname: string
  /**
   * A single address without a prefix length. Proxmox reads `192.168.80.50/24`
   * as the whole `192.168.80.0/24` network, which would match every tenant.
   */
  ipAddress: string
}

/** An organization's set or a VM's; both endpoints behave the same. */
interface ProxmoxIpset {
  create(): Promise<unknown>
  entries(): {
    $: (cidr: string) => { $delete: () => Promise<unknown> }
    $get: () => Promise<{ cidr: string }[]>
    $post: (entry: { cidr: string; comment: string }) => Promise<unknown>
  }
}

/**
 * Makes a set hold exactly the addresses `loadWanted` returns.
 *
 * - Missing addresses are added before others are removed, so a running VM never
 *   loses its match in between.
 * - The set is read before the database: an address another job adds meanwhile
 *   is then either not in the list or already wanted, and never removed.
 */
async function syncIpset(
  set: ProxmoxIpset,
  loadWanted: () => Promise<Address[]>,
): Promise<void> {
  let current: string[] = []
  try {
    const entries = await set.entries().$get()
    current = entries.map((entry) => entry.cidr)
  } catch (error) {
    if (!isProxmoxNotFoundError(error)) throw error
    await set.create()
  }

  const wanted = await loadWanted()
  const wantedIps = new Set(wanted.map((address) => address.ipAddress))

  for (const { hostname, ipAddress } of wanted) {
    if (current.includes(ipAddress)) continue
    try {
      await set.entries().$post({ cidr: ipAddress, comment: hostname })
    } catch (error) {
      if (!isProxmoxAlreadyExistsError(error)) throw error
    }
  }

  for (const cidr of current) {
    if (!wantedIps.has(cidr)) await set.entries().$(cidr).$delete()
  }
}

/** The organization's set holds the addresses of its instances. */
export async function syncOrgIpset(
  proxmox: Proxmox.Api,
  organizationId: string,
): Promise<void> {
  await syncIpset(
    {
      create: () => ensureOrgIpset(proxmox, organizationId),
      entries: () =>
        proxmox.cluster.firewall.ipset.$(orgIpsetName(organizationId)),
    },
    () =>
      db
        .select({
          hostname: instanceTable.hostname,
          ipAddress: ipAllocationTable.ipAddress,
        })
        .from(ipAllocationTable)
        .innerJoin(
          instanceTable,
          eq(instanceTable.id, ipAllocationTable.instanceId),
        )
        .where(
          and(
            eq(instanceTable.organizationId, organizationId),
            // The delete worker is about to release these addresses.
            notInArray(instanceTable.status, ["deleted", "deleting"]),
          ),
        ),
  )
}

/** The VM may only send from its own addresses. */
export async function syncInstanceIpFilter(
  proxmox: Proxmox.Api,
  instance: { id: string; pveVmid: number },
): Promise<void> {
  const ipsets = () =>
    proxmox.nodes.$(PROXMOX_DEFAULT_NODE).qemu.$(instance.pveVmid).firewall
      .ipset

  await syncIpset(
    {
      create: () =>
        ipsets().$post({ comment: "IP filter for net0", name: IP_FILTER_NAME }),
      entries: () => ipsets().$(IP_FILTER_NAME),
    },
    () =>
      db
        .select({
          hostname: instanceTable.hostname,
          ipAddress: ipAllocationTable.ipAddress,
        })
        .from(ipAllocationTable)
        .innerJoin(
          instanceTable,
          eq(instanceTable.id, ipAllocationTable.instanceId),
        )
        .where(eq(instanceTable.id, instance.id)),
  )
}

/**
 * Corrects the address sets of every live instance and its organization. One
 * that fails does not stop the rest.
 */
export async function reconcileFirewallAddresses(
  proxmox: Proxmox.Api,
): Promise<{ failed: number; synced: number }> {
  const instances = await db
    .select({
      id: instanceTable.id,
      organizationId: instanceTable.organizationId,
      pveVmid: instanceTable.pveVmid,
    })
    .from(instanceTable)
    .where(
      and(
        isNull(instanceTable.deletedAt),
        // Provisioning sets these up itself once the VM exists.
        notInArray(instanceTable.status, ["queued", "provisioning"]),
      ),
    )

  const syncs = [
    ...instances.map((instance) => ({
      name: `instance ${instance.id}`,
      run: () => syncInstanceIpFilter(proxmox, instance),
    })),
    ...[...new Set(instances.map((i) => i.organizationId))].map((id) => ({
      name: `organization ${id}`,
      run: () => syncOrgIpset(proxmox, id),
    })),
  ]

  let failed = 0
  for (const { name, run } of syncs) {
    try {
      await run()
    } catch (error) {
      failed += 1
      console.error(`Failed to sync firewall addresses of ${name}`, error)
    }
  }
  return { failed, synced: syncs.length - failed }
}
