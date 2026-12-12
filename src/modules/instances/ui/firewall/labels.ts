import { formatPortRange } from "@/modules/instances/helpers/firewall-port"
import type { FirewallRuleFields } from "@/modules/instances/schemas/firewall-rule"

type Action = FirewallRuleFields["action"]
type Protocol = FirewallRuleFields["protocol"]
type SourceType = FirewallRuleFields["sourceType"]

export const ACTION_LABELS: Record<Action, string> = {
  ACCEPT: "Allow",
  DROP: "Deny",
}

export const PROTOCOL_LABELS: Record<Protocol, string> = {
  any: "Any",
  icmp: "ICMP",
  tcp: "TCP",
  udp: "UDP",
}

export const SOURCE_LABELS: Record<
  SourceType,
  { description: string; label: string }
> = {
  any: { description: "Any IPv4 address", label: "Anywhere" },
  cidr: {
    description: "One address or a network you enter",
    label: "IP address or range",
  },
  org: {
    description: "Other instances in this organization",
    label: "Organization instances",
  },
}

/** Ports only mean something for TCP and UDP. */
export function protocolHasPorts(protocol: Protocol) {
  return protocol === "tcp" || protocol === "udp"
}

/** "TCP 443", "UDP all ports", "ICMP", "Any protocol". */
export function describeTraffic(
  rule: Pick<FirewallRuleFields, "portRange" | "protocol">,
) {
  if (rule.protocol === "any") return "Any protocol"
  if (!protocolHasPorts(rule.protocol)) return PROTOCOL_LABELS[rule.protocol]

  const ports = rule.portRange ? formatPortRange(rule.portRange) : "all ports"
  return `${PROTOCOL_LABELS[rule.protocol]} ${ports}`
}

/** "Anywhere", "Organization instances" or the address itself. */
export function describeSource(
  rule: Pick<FirewallRuleFields, "sourceCidr" | "sourceType">,
) {
  if (rule.sourceType === "cidr" && rule.sourceCidr) return rule.sourceCidr
  return SOURCE_LABELS[rule.sourceType].label
}
