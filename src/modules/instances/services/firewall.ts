import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import {
  isProxmoxAlreadyExistsError,
  isProxmoxNotFoundError,
} from "@/lib/proxmox"
import { parsePortRange } from "@/modules/instances/helpers/firewall-port"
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
  internetAccess: boolean
  organizationId: string
  subnetCidr: string // cloud network
}

/** What an instance's firewall does with traffic no rule matched. */
export const INSTANCE_FIREWALL_POLICY = {
  in: "DROP",
  out: "ACCEPT",
} as const satisfies Record<"in" | "out", "ACCEPT" | "DROP">

export function orgIpsetName(organizationId: string) {
  return `org_${organizationId.toLowerCase()}`
}

/**
 * Keeps platform operators able to reach every instance over SSH. These go
 * before every rule an organization controls (see `composeInstanceRules`), so
 * blocking port 22 never locks operators out.
 */
export function buildOperatorRules(
  adminCidr: string,
): ProxmoxDirectionalRuleInput[] {
  return [
    {
      action: "ACCEPT",
      comment: "Platform operator SSH access",
      dport: "22",
      enable: 1,
      proto: "tcp",
      source: adminCidr,
      type: "in",
    },
  ]
}

/** What applies to traffic the organization's own rules did not decide. */
export function buildPlatformRules({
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

/** Ports as Proxmox writes them; rules saved as `8000-8080` become `8000:8080`. */
function toProxmoxPorts(portRange: string | null): string | undefined {
  if (!portRange) return undefined
  const parsed = parsePortRange(portRange)
  // Leave anything unreadable to Proxmox, which names the problem in the sync error.
  return "value" in parsed ? (parsed.value ?? undefined) : portRange
}

/**
 * An instance or security group rule as Proxmox expects it.
 *
 * Proxmox only accepts ports together with a protocol. Ports belong to TCP and
 * UDP, so a rule for any protocol with ports becomes two rules, one for each.
 */
export function toProxmoxRules(
  rule: FirewallRuleFields,
  context: { organizationId: string },
): ProxmoxDirectionalRuleInput[] {
  const source =
    rule.sourceType === "cidr"
      ? (rule.sourceCidr ?? undefined)
      : rule.sourceType === "org"
        ? `+${orgIpsetName(context.organizationId)}`
        : undefined

  const base = {
    action: rule.action,
    comment: rule.comment ?? undefined,
    enable: rule.enabled ? 1 : 0,
    source,
    type: "in",
  } as const

  const dport =
    rule.protocol === "icmp" ? undefined : toProxmoxPorts(rule.portRange)

  if (rule.protocol !== "any") {
    return [{ ...base, dport, proto: rule.protocol }]
  }
  if (!dport) {
    return [{ ...base, dport: undefined, proto: undefined }]
  }
  return (["tcp", "udp"] as const).map((proto) => ({ ...base, dport, proto }))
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
 *
 * Posting in reverse writes the first rules last, so one rejected rule would
 * leave them out. `keepOnFailure` is put on top of whatever was written when
 * that happens, before the error is rethrown.
 */
export async function replaceRules(
  target: ProxmoxRuleTarget,
  rules: readonly ProxmoxFirewallRuleInput[],
  {
    keepOnFailure = [],
  }: { keepOnFailure?: readonly ProxmoxFirewallRuleInput[] } = {},
) {
  const existingRules = await target.list()

  const byDescendingPos = [...existingRules].sort((a, b) => b.pos - a.pos)

  for (const rule of byDescendingPos) {
    await target.remove(rule.pos).catch((e: unknown) => {
      if (!isProxmoxNotFoundError(e)) throw e
    })
  }

  try {
    for (const rule of [...rules].reverse()) {
      await target.create(rule)
    }
  } catch (error) {
    for (const rule of [...keepOnFailure].reverse()) {
      // Best effort: the error worth reporting is the one that stopped the sync.
      await target.create(rule).catch(() => null)
    }
    throw error
  }
}

export async function replaceProxmoxRules(
  proxmox: Proxmox.Api,
  data: {
    /** Also part of `rules`; kept in place when the sync fails halfway. */
    operatorRules: ProxmoxDirectionalRuleInput[]
    rules: ProxmoxFirewallRuleInput[]
    vmid: number
  },
) {
  await replaceRules(vmRuleTarget(proxmox, data.vmid), data.rules, {
    keepOnFailure: data.operatorRules,
  })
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
  const operatorRules = buildOperatorRules(data.adminCidr)
  const platformRules = buildPlatformRules({
    internetAccess: data.internetAccess,
    organizationId: data.organizationId,
    subnetCidr: data.subnetCidr,
  })

  await replaceProxmoxRules(proxmox, {
    operatorRules,
    rules: [...operatorRules, ...platformRules],
    vmid: data.vmid,
  })
}
