import type {
  ProxmoxDirectionalRuleInput,
  ProxmoxFirewallRuleInput,
  ProxmoxGroupRuleInput,
} from "@/modules/instances/services/firewall"

export interface AttachedSecurityGroupRef {
  pveName: string
  securityGroupId: string
}

/**
 * It names the group only by its Proxmox name and id, never by its display name,
 * so renaming a group never has to rewrite the instances it is attached to.
 */
export function toSecurityGroupRef(
  group: AttachedSecurityGroupRef,
): ProxmoxGroupRuleInput {
  return {
    action: group.pveName,
    comment: `Security group ${group.securityGroupId}`,
    enable: 1,
    type: "group",
  }
}

/**
 * Proxmox stops at the first rule that matches, so the order is the policy:
 *
 * 1. The instance's own rules: the most specific, so an instance can make an
 *    exception to a group it uses.
 * 2. Attached security groups, in the order they were attached.
 * 3. The platform rules, which catch whatever the rules above did not decide.
 */
export function composeInstanceRules(input: {
  groups: readonly AttachedSecurityGroupRef[]
  instanceRules: readonly ProxmoxDirectionalRuleInput[]
  platformRules: readonly ProxmoxDirectionalRuleInput[]
}): ProxmoxFirewallRuleInput[] {
  return [
    ...input.instanceRules,
    ...input.groups.map(toSecurityGroupRef),
    ...input.platformRules,
  ]
}
