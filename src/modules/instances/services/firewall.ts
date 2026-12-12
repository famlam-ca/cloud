import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import {
  isProxmoxAlreadyExistsError,
  isProxmoxNotFoundError,
} from "@/lib/proxmox"
import type { FirewallRuleFields } from "@/modules/instances/schemas/firewall-rule"

const PROXMOX_DEFAULT_NODE = env.PROXMOX_NODE

export interface ProxmoxDirectionalRuleInput {
  action: "ACCEPT" | "DROP"
  comment?: string
  dest?: string
  dport?: string
  enable: 0 | 1
  proto?: "icmp" | "tcp" | "udp"
  source?: string
  type: "in" | "out"
}

/**
 * A VM rule that jumps into a cluster security group.
 * Proxmox puts the group's name in `action`.
 */
export interface ProxmoxGroupRuleInput {
  action: string
  comment?: string
  enable: 0 | 1
  type: "group"
}

export type ProxmoxFirewallRuleInput =
  | ProxmoxDirectionalRuleInput
  | ProxmoxGroupRuleInput

interface PlatformRulesInput {
  adminCidr: string
  internetAccess: boolean
  organizationId: string
  subnetCidr: string // cloud network
}

export function orgIpsetName(organizationId: string) {
  return `org_${organizationId.toLowerCase()}`
}

export function buildPlatformRules({
  adminCidr,
  internetAccess,
  organizationId,
  subnetCidr,
}: PlatformRulesInput): ProxmoxDirectionalRuleInput[] {
  const orgId = organizationId.toLowerCase()
  const ipsetName = orgIpsetName(organizationId)

  const internetAccessRules: ProxmoxDirectionalRuleInput[] = [
    {
      action: "ACCEPT",
      comment: `Allow outbound to organization ${orgId}`,
      dest: `+${ipsetName}`,
      enable: 1,
      type: "out",
    },
    // TODO: Future integration
    // {
    //   action: "ACCEPT",
    //   comment: "Allow outbound to internal platform services",
    //   dest: `+${internalServicesIpsetName}`,
    //   enable: 1,
    //   type: "out",
    // },
    {
      action: "DROP",
      comment: "Internet access disabled for this instance",
      dest: "0.0.0.0/0",
      enable: 1,
      type: "out",
    },
  ]

  const platformRules: ProxmoxDirectionalRuleInput[] = [
    {
      action: "ACCEPT",
      comment: "Platform operator SSH access",
      dport: "22",
      enable: 1,
      proto: "tcp",
      source: adminCidr,
      type: "in",
    },
    {
      action: "ACCEPT",
      comment: `Allow access from organization ${orgId}`,
      enable: 1,
      source: `+${ipsetName}`,
      type: "in",
    },
    {
      action: "DROP",
      comment: "Deny other tenants on shared subnet",
      enable: 1,
      source: subnetCidr,
      type: "in",
    },
    ...(internetAccess === false ? internetAccessRules : []),
  ]

  return platformRules
}

/** An instance or security group rule as Proxmox expects it. */
export function toProxmoxRule(
  rule: FirewallRuleFields,
  context: { organizationId: string },
): ProxmoxDirectionalRuleInput {
  const source =
    rule.sourceType === "cidr"
      ? (rule.sourceCidr ?? undefined)
      : rule.sourceType === "org"
        ? `+${orgIpsetName(context.organizationId)}`
        : undefined

  return {
    action: rule.action,
    comment: rule.comment ?? undefined,
    dport: rule.protocol === "icmp" ? undefined : (rule.portRange ?? undefined),
    enable: rule.enabled ? 1 : 0,
    proto: rule.protocol === "any" ? undefined : rule.protocol,
    source,
    type: "in",
  }
}

/**
 * A Proxmox rule list: a VM's rules or a cluster security group's rules. Both
 * endpoints behave the same, because Proxmox serves them from one rules class.
 */
export interface ProxmoxRuleTarget {
  create(rule: ProxmoxFirewallRuleInput): Promise<unknown>
  list(): Promise<{ pos: number }[]>
  remove(pos: number): Promise<unknown>
}

export function vmRuleTarget(
  proxmox: Proxmox.Api,
  vmid: number,
): ProxmoxRuleTarget {
  const rules = () =>
    proxmox.nodes.$(PROXMOX_DEFAULT_NODE).qemu.$(vmid).firewall.rules
  return {
    create: (rule) => rules().$post(rule),
    list: () => rules().$get(),
    remove: (pos) => rules().$(String(pos)).$delete(),
  }
}

export function securityGroupRuleTarget(
  proxmox: Proxmox.Api,
  group: string,
): ProxmoxRuleTarget {
  const rules = () => proxmox.cluster.firewall.groups.$(group)
  return {
    create: (rule) => rules().$post(rule),
    list: () => rules().$get(),
    remove: (pos) => rules().$(String(pos)).$delete(),
  }
}

/**
 * Replace every rule of `target` with `rules`, in that order.
 *
 * Proxmox quirks:
 * - Deleting a rule shifts the positions after it, so delete from the highest
 *   `pos` down.
 * - POST inserts at position 0 and ignores `pos`, so post in reverse.
 */
export async function replaceRules(
  target: ProxmoxRuleTarget,
  rules: readonly ProxmoxFirewallRuleInput[],
) {
  const existingRules = await target.list()

  const byDescendingPos = [...existingRules].sort((a, b) => b.pos - a.pos)

  for (const rule of byDescendingPos) {
    await target.remove(rule.pos).catch((e: unknown) => {
      if (!isProxmoxNotFoundError(e)) throw e
    })
  }

  for (const rule of [...rules].reverse()) {
    await target.create(rule)
  }
}

export async function replaceProxmoxRules(
  proxmox: Proxmox.Api,
  data: {
    rules: ProxmoxFirewallRuleInput[]
    vmid: number
  },
) {
  await replaceRules(vmRuleTarget(proxmox, data.vmid), data.rules)
}

/** Create orgs's IPSet if it does not exist yet. */
export async function ensureOrgIpset(
  proxmox: Proxmox.Api,
  organizationId: string,
) {
  try {
    await proxmox.cluster.firewall.ipset.$post({
      comment: organizationId.toLowerCase(),
      name: orgIpsetName(organizationId),
    })
  } catch (error) {
    if (!isProxmoxAlreadyExistsError(error)) throw error
  }
}

export async function syncPlatformFirewallRules(
  proxmox: Proxmox.Api,
  data: {
    adminCidr: string
    internetAccess: boolean
    organizationId: string
    subnetCidr: string
    vmid: number
  },
) {
  const platformRules = buildPlatformRules({
    adminCidr: data.adminCidr,
    internetAccess: data.internetAccess,
    organizationId: data.organizationId,
    subnetCidr: data.subnetCidr,
  })

  await replaceProxmoxRules(proxmox, {
    rules: platformRules,
    vmid: data.vmid,
  })
}
