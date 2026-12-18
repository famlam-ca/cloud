import { eq } from "drizzle-orm"
import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import {
  isProxmoxAlreadyExistsError,
  isProxmoxPermissionError,
} from "@/lib/proxmox"
import type { ResourcePlan } from "@/modules/catalog/schemas/resource-plan"
import {
  INSTANCE_FIREWALL_POLICY,
  ensureOrgIpset,
  orgIpsetName,
  syncPlatformFirewallRules,
} from "@/modules/instances/services/firewall"
import { db } from "@/server/db"
import { sshKeyTable } from "@/server/db/schema"

const PROXMOX_DEFAULT_NODE = env.PROXMOX_NODE
const PROXMOX_DEFAULT_POOL = env.PROXMOX_POOL
const OPNSENSE_CLOUD_NETWORK_VLAN_ID = env.OPNSENSE_CLOUD_NETWORK_VLAN_ID
const TASK_POLL_INTERVAL_MS = 1000
const TASK_TIMEOUT_MS = 180_000

export async function cloneInstance(
  proxmox: Proxmox.Api,
  data: {
    hostname: string
    nextVmid: number
    osVmid: number
  },
): Promise<void> {
  const upid = await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(data.osVmid)
    .clone.$post({
      full: true,
      name: data.hostname,
      newid: data.nextVmid,
      pool: PROXMOX_DEFAULT_POOL,
    })

  await waitForProxmoxTask(proxmox, upid)
}

export async function configureInstance(
  proxmox: Proxmox.Api,
  data: {
    macAddress: string
    network: {
      gateway: string
      ip: string
    }
    nextVmid: number
    plan: ResourcePlan
    sshKeyId: string
  },
): Promise<void> {
  const [sshKey] = await db
    .select()
    .from(sshKeyTable)
    .where(eq(sshKeyTable.id, data.sshKeyId))

  if (!sshKey) {
    throw new Error(`SSH key with ID ${data.sshKeyId} not found`)
  }

  const config: Omit<Proxmox.nodesQemuConfigVmConfig, "digest"> = {
    agent: "enabled=1,fstrim_cloned_disks=1,freeze-fs=1,type=virtio",
    autostart: true,
    bios: "seabios", // TODO: if Windows, use "bios=ovmf"
    ciupgrade: true,
    ciuser: "cloud-user",
    cores: data.plan.cores,
    description: `
Template: ${data.plan.name}
Organization: ${sshKey.organizationId}
Creator: ${sshKey.userId}
`,
    ipconfig0: `gw=${data.network.gateway},ip=${data.network.ip}`,
    memory: String(data.plan.memory),
    nameserver: data.network.gateway,
    net0: `model=virtio,bridge=vmbr0,firewall=1,macaddr=${data.macAddress},tag=${OPNSENSE_CLOUD_NETWORK_VLAN_ID}`,
    searchdomain: "local",
    sshkeys: encodeURIComponent(`${sshKey.publicKey}`),
  } as Proxmox.nodesQemuConfigVmConfig

  await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(data.nextVmid)
    .config.$post(config)

  const upid = await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(data.nextVmid)
    .resize.$put({ disk: "scsi0", size: `${data.plan.disk}G` })

  if (!upid) {
    throw new Error(`Failed to configure instance with vmid ${data.nextVmid}`)
  }
}

export async function configureInstanceFirewall(
  proxmox: Proxmox.Api,
  data: {
    adminCidr: string
    hostname: string
    internetAccess: boolean
    network: {
      ip: string
    }
    organizationId: string
    vmid: number
  },
) {
  const ipsetName = orgIpsetName(data.organizationId)

  await ensureOrgIpset(proxmox, data.organizationId)

  try {
    await proxmox.cluster.firewall.ipset.$(ipsetName).$post({
      cidr: String(data.network.ip),
      comment: data.hostname,
    })
  } catch (error) {
    if (!isProxmoxAlreadyExistsError(error)) throw error
  }

  await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(data.vmid)
    .firewall.options.$put({
      enable: true,
      ipfilter: true,
      policy_in: INSTANCE_FIREWALL_POLICY.in,
      policy_out: INSTANCE_FIREWALL_POLICY.out,
    })

  await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(data.vmid)
    .firewall.ipset.$post({
      comment: "IP filter for net0",
      name: "ipfilter-net0",
    })

  await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(data.vmid)
    .firewall.ipset.$("ipfilter-net0")
    .$post({
      cidr: String(data.network.ip),
      comment: data.hostname,
    })

  await syncPlatformFirewallRules(proxmox, {
    adminCidr: env.PLATFORM_ADMIN_CIDR,
    internetAccess: data.internetAccess,
    organizationId: data.organizationId,
    subnetCidr: env.CLOUD_NETWORK_CIDR,
    vmid: data.vmid,
  })
}

async function waitForVmStatus(
  proxmox: Proxmox.Api,
  vmid: number,
  desiredStatus: "running" | "stopped",
): Promise<{ vmid: number }> {
  const deadline = Date.now() + TASK_TIMEOUT_MS

  while (Date.now() < deadline) {
    const current = await proxmox.nodes
      .$(PROXMOX_DEFAULT_NODE)
      .qemu.$(vmid)
      .status.current.$get()
    if (current.status === desiredStatus) return { vmid: current.vmid }
    await new Promise((resolve) => setTimeout(resolve, TASK_POLL_INTERVAL_MS))
  }
  throw new Error(
    `Timed out waiting for instance ${vmid} to reach status ${desiredStatus}`,
  )
}

export async function startInstance(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<{ vmid: number }> {
  await proxmox.nodes.$(PROXMOX_DEFAULT_NODE).qemu.$(vmid).status.start.$post()
  return waitForVmStatus(proxmox, vmid, "running")
}

export async function rebootInstance(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<{ vmid: number }> {
  await proxmox.nodes.$(PROXMOX_DEFAULT_NODE).qemu.$(vmid).status.reboot.$post()
  return waitForVmStatus(proxmox, vmid, "running")
}

export async function shutdownInstance(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<{ vmid: number }> {
  await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .qemu.$(vmid)
    .status.shutdown.$post()
  return waitForVmStatus(proxmox, vmid, "stopped")
}

export async function stopInstance(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<{ vmid: number }> {
  await proxmox.nodes.$(PROXMOX_DEFAULT_NODE).qemu.$(vmid).status.stop.$post()
  return waitForVmStatus(proxmox, vmid, "stopped")
}

export function isVmNotFoundError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes("does not exist")
}

/** Whether no VM in the cluster uses `vmid`. Needs no Proxmox privileges. */
export async function isVmidFree(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<boolean> {
  try {
    await proxmox.cluster.nextid.$get({ vmid })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // Proxmox: "guest ID 8000 is already in use".
    if (/already (?:in use|exists)/i.test(message)) return false
    throw error
  }
}

/**
 * Whether `error` means the VM is gone. The API token only has access to the
 * VMs in its pool, so for a VM that does not exist Proxmox answers 403 rather
 * than 404. A 403 for a VM that does exist is a real permission problem.
 */
async function isVmGone(
  proxmox: Proxmox.Api,
  vmid: number,
  error: unknown,
): Promise<boolean> {
  if (isVmNotFoundError(error)) return true
  return isProxmoxPermissionError(error) && (await isVmidFree(proxmox, vmid))
}

export async function stopInstanceIfRunning(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<void> {
  let instanceStatus: Awaited<ReturnType<typeof getStatus>>

  async function getStatus() {
    return proxmox.nodes
      .$(PROXMOX_DEFAULT_NODE)
      .qemu.$(vmid)
      .status.current.$get()
  }

  try {
    instanceStatus = await getStatus()
  } catch (error) {
    if (await isVmGone(proxmox, vmid, error)) {
      console.warn(`Instance ${vmid} does not exist.`)
      return
    }
    throw error
  }

  if (instanceStatus.status !== "running") {
    console.warn(`Instance ${vmid} is not running (${instanceStatus.status}).`)
    return
  }

  await stopInstance(proxmox, vmid)
}

export async function destroyInstance(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<void> {
  let upid: string

  try {
    upid = await proxmox.nodes.$(PROXMOX_DEFAULT_NODE).qemu.$(vmid).$delete()
  } catch (error) {
    if (await isVmGone(proxmox, vmid, error)) {
      console.warn(`Instance ${vmid} already destroyed.`)
      return
    }
    console.error(`Error destroying instance with vmid ${vmid}:`, error)
    throw error
  }

  await waitForProxmoxTask(proxmox, upid)
}

export async function waitForProxmoxTask(
  proxmox: Proxmox.Api,
  upid: string,
  opts: { pollIntervalMs?: number; timeoutMs?: number } = {},
): Promise<void> {
  const pollIntervalMs = opts.pollIntervalMs ?? TASK_POLL_INTERVAL_MS
  const deadline = Date.now() + (opts.timeoutMs ?? TASK_TIMEOUT_MS)

  while (Date.now() < deadline) {
    const task = await proxmox.nodes
      .$(PROXMOX_DEFAULT_NODE)
      .tasks.$(upid)
      .status.$get()
    if (task.status === "stopped") {
      // Proxmox reports "WARNINGS: n" for tasks that finished but logged
      // warnings (common for vzdump); that is still a success.
      const ok =
        task.exitstatus === "OK" || task.exitstatus?.startsWith("WARNINGS")
      if (!ok) {
        throw new Error(`Task ${upid} failed: ${task.exitstatus}`)
      }
      return
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
  }

  throw new Error(`Timed out waiting for task ${upid}`)
}
