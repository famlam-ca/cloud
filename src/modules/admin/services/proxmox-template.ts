import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import {
  getProxmoxClient,
  isProxmoxAlreadyExistsError,
  isProxmoxNotFoundError,
  isProxmoxPermissionError,
} from "@/lib/proxmox"
import { waitForProxmoxTask } from "@/modules/instances/services/instance"

import type { ProxmoxTemplateState } from "../schemas/starter"

/**
 * What sits at a VMID on the node instances are cloned on.
 *
 * The API token only has access to the VMs in its pool, and for any other
 * VMID, free or taken, Proxmox answers 403 rather than 404. A 403 is settled
 * by asking the cluster whether the VMID is free, which needs no privileges.
 * Throws when a VM the token cannot access holds it.
 */
export async function getProxmoxTemplateState(
  vmid: number,
): Promise<Exclude<ProxmoxTemplateState, "unknown">> {
  const proxmox = getProxmoxClient()
  try {
    const config = await proxmox.nodes
      .$(env.PROXMOX_NODE)
      .qemu.$(vmid)
      .config.$get()
    return config.template ? "template" : "vm"
  } catch (error) {
    if (isProxmoxNotFoundError(error)) return "missing"
    if (!isProxmoxPermissionError(error)) throw error
  }

  if (await isVmidFree(proxmox, vmid)) return "missing"
  throw new Error(
    `VMID ${vmid} is taken by a VM HHN Cloud cannot access, most likely one outside pool ${env.PROXMOX_POOL}. Move it into the pool or use another VMID.`,
  )
}

async function isVmidFree(proxmox: Proxmox.Api, vmid: number) {
  try {
    await proxmox.cluster.nextid.$get({ vmid })
    return true
  } catch (error) {
    if (isProxmoxAlreadyExistsError(error)) return false
    throw error
  }
}

/**
 * Waits until the cluster resource list shows `vmid` as a template. It is
 * refreshed separately from the VM config and can lag a conversion by several
 * seconds.
 */
export async function waitUntilListedAsTemplate(
  vmid: number,
  { intervalMs = 1000, timeoutMs = 30_000 } = {},
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const resources = await getProxmoxClient().cluster.resources.$get({
        type: "vm",
      })
      if (resources.some((vm) => vm.vmid === vmid && !!vm.template)) {
        return true
      }
    } catch {
      // Unreachable for a moment: try again until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  return false
}

export async function getUsedVmids(): Promise<number[]> {
  const resources = await getProxmoxClient().cluster.resources.$get({
    type: "vm",
  })
  return resources.flatMap((vm) =>
    typeof vm.vmid === "number" ? [vm.vmid] : [],
  )
}

export type ProxmoxStorage = {
  avail: number | null
  content: string[]
  storage: string
  total: number | null
  type: string
}

/** Enabled storages on the platform's node with their content types. */
export async function getNodeStorages(): Promise<ProxmoxStorage[]> {
  const storages = await getProxmoxClient()
    .nodes.$(env.PROXMOX_NODE)
    .storage.$get({ enabled: true })
  return storages
    .map((s) => ({
      avail: s.avail ?? null,
      content: s.content.split(",").map((c) => c.trim()),
      storage: s.storage,
      total: s.total ?? null,
      type: s.type,
    }))
    .toSorted((a, b) => a.storage.localeCompare(b.storage))
}

/** Removes a a downloaded image. Gone already counts as done. */
export async function deleteStorageVolume(volume: string) {
  const storage = volume.split(":")[0] ?? ""
  const proxmox = getProxmoxClient()
  try {
    const upid = await proxmox.nodes
      .$(env.PROXMOX_NODE)
      .storage.$(storage)
      .content.$(volume)
      .$delete()
    if (typeof upid === "string" && upid.startsWith("UPID:")) {
      await waitForProxmoxTask(proxmox, upid)
    }
  } catch (error) {
    if (isProxmoxNotFoundError(error)) return
    throw error
  }
}

/**
 * Destroys a VM or template with its disks. Gone already counts as done.
 * ! Callers make sure the VMID is one the platform built.
 */
export async function destroyProxmoxVm(vmid: number) {
  const proxmox = getProxmoxClient()
  try {
    const upid = await proxmox.nodes
      .$(env.PROXMOX_NODE)
      .qemu.$(vmid)
      .$delete({ "destroy-unreferenced-disks": true, purge: true })
    await waitForProxmoxTask(proxmox, upid)
  } catch (error) {
    if (isProxmoxNotFoundError(error)) return
    throw error
  }
}
