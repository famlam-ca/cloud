import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import type { InstanceStatusEnum } from "@/modules/instances/schemas/instance"
import type { SshStatus } from "@/modules/instances/schemas/ssh-status"
import { isSshAnswering } from "@/modules/instances/services/ssh-probe"

/** How long after boot a silent SSH server still counts as starting up. */
const BOOT_GRACE_MS = 5 * 60 * 1000

/**
 * Checks SSH on an instance from the platform's own network. The operator
 * firewall rule (`buildOperatorRules`) always lets that through, so the answer
 * is about the SSH server and not about who the organization's rules let in.
 */
export async function getSshStatus(
  proxmox: Proxmox.Api,
  instance: {
    ipAllocations: { ipAddress: string; isPrimary: boolean }[]
    pveVmid: number
    status: InstanceStatusEnum
  },
): Promise<SshStatus> {
  if (instance.status !== "running") {
    return { bootedAt: null, status: "offline" }
  }

  const address =
    instance.ipAllocations.find((allocation) => allocation.isPrimary) ??
    instance.ipAllocations[0]

  if (address && (await isSshAnswering(address.ipAddress))) {
    return { bootedAt: null, status: "ready" }
  }

  // Without Proxmox we cannot tell how long it has been up, only that SSH
  // does not answer.
  const vm = await proxmox.nodes
    .$(env.PROXMOX_NODE)
    .qemu.$(instance.pveVmid)
    .status.current.$get()
    .catch(() => null)

  if (!vm) return { bootedAt: null, status: "unresponsive" }
  // Shut down from inside the instance, which our own status does not notice.
  if (vm.status !== "running") return { bootedAt: null, status: "offline" }

  const uptimeMs = (vm.uptime ?? 0) * 1000

  return {
    bootedAt: new Date(Date.now() - uptimeMs),
    status: uptimeMs < BOOT_GRACE_MS ? "starting" : "unresponsive",
  }
}
