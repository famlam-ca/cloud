import { env } from "@/env"
import { getProxmoxClient, isProxmoxNotFoundError } from "@/lib/proxmox"

import type { ProxmoxTemplateState } from "../schemas/starter"

/** What sits at a VMID on the node instances are cloned on. */
export async function getProxmoxTemplateState(
  vmid: number,
): Promise<Exclude<ProxmoxTemplateState, "unknown">> {
  try {
    const config = await getProxmoxClient()
      .nodes.$(env.PROXMOX_NODE)
      .qemu.$(vmid)
      .config.$get()
    return config.template ? "template" : "vm"
  } catch (error) {
    if (isProxmoxNotFoundError(error)) return "missing"
    throw error
  }
}
