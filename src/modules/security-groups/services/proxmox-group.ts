import type { Proxmox } from "proxmox-api"

import {
  isProxmoxAlreadyExistsError,
  isProxmoxNotFoundError,
} from "@/lib/proxmox"
import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import type { FirewallRuleFields } from "@/modules/instances/schemas/firewall-rule"
import {
  ensureOrgIpset,
  replaceRules,
  securityGroupRuleTarget,
  toProxmoxRules,
} from "@/modules/instances/services/firewall"
import {
  generatePveSecurityGroupName,
  isValidPveSecurityGroupName,
} from "@/modules/security-groups/helpers/pve-name"

const CREATE_ATTEMPTS = 3

export async function proxmoxSecurityGroupExists(
  proxmox: Proxmox.Api,
  pveName: string,
) {
  const groups = await proxmox.cluster.firewall.groups.$get()
  return groups.some((group) => group.group === pveName)
}

async function createProxmoxGroup(
  proxmox: Proxmox.Api,
  pveName: string,
  securityGroupId: string,
) {
  if (!isValidPveSecurityGroupName(pveName)) {
    throw new Error(`Invalid Proxmox security group name: ${pveName}`)
  }
  await proxmox.cluster.firewall.groups.$post({
    comment: `hhn:${securityGroupId}`,
    group: pveName,
  })
}

/**
 * Creates an empty Proxmox security group and returns the name.
 * Runs before the row exists, because Proxmox rejects rules it does not know.
 */
export async function createProxmoxSecurityGroup(
  proxmox: Proxmox.Api,
  securityGroupId: string,
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const pveName = generatePveSecurityGroupName()
    try {
      await createProxmoxGroup(proxmox, pveName, securityGroupId)
      return pveName
    } catch (error) {
      if (!isProxmoxAlreadyExistsError(error) || attempt >= CREATE_ATTEMPTS) {
        throw error
      }
    }
  }
}

/**
 * Removes the Proxmox group. Proxmox only deletes empty groups, so its rules
 * go first. A group that is already gone counts as deleted.
 */
export async function deleteProxmoxSecurityGroup(
  proxmox: Proxmox.Api,
  pveName: string,
) {
  if (!(await proxmoxSecurityGroupExists(proxmox, pveName))) return

  await replaceRules(securityGroupRuleTarget(proxmox, pveName), [])
  await proxmox.cluster.firewall.groups
    .$(pveName)
    .$delete()
    .catch((error: unknown) => {
      if (!isProxmoxNotFoundError(error)) throw error
    })
}

/**
 * Makes the Proxmox group hold exactly `rules`, in order.
 * Recreates the group if it went missing.
 */
export async function syncProxmoxSecurityGroup(
  proxmox: Proxmox.Api,
  data: {
    organizationId: string
    pveName: string
    rules: readonly FirewallRuleFields[]
    securityGroupId: string
  },
) {
  for (const rule of data.rules) {
    const error = validateSourcePair(rule.sourceType, rule.sourceCidr)
    if (error) {
      throw new Error(
        `Rule "${rule.comment || rule.sourceCidr}" is invalid: ${error}`,
      )
    }
  }

  if (!(await proxmoxSecurityGroupExists(proxmox, data.pveName))) {
    try {
      await createProxmoxGroup(proxmox, data.pveName, data.securityGroupId)
    } catch (error) {
      if (!isProxmoxAlreadyExistsError(error)) throw error
    }
  }

  // Rules with source "org" use the organization's IPSet, which only exists
  // once the organization had an instance.
  if (data.rules.some((rule) => rule.sourceType === "org")) {
    await ensureOrgIpset(proxmox, data.organizationId)
  }

  await replaceRules(
    securityGroupRuleTarget(proxmox, data.pveName),
    data.rules.flatMap((rule) =>
      toProxmoxRules(rule, { organizationId: data.organizationId }),
    ),
  )
}
