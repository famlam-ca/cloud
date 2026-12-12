import { describe, expect, it, vi } from "vite-plus/test"

import type { FirewallRuleFields } from "@/modules/instances/schemas/firewall-rule"
import { toProxmoxRules } from "@/modules/instances/services/firewall"

vi.mock("@/env", () => ({ env: { PROXMOX_NODE: "node" } }))

const context = { organizationId: "ORG1" }

function rule(patch: Partial<FirewallRuleFields>): FirewallRuleFields {
  return {
    action: "ACCEPT",
    comment: null,
    enabled: true,
    portRange: null,
    protocol: "tcp",
    sourceCidr: null,
    sourceType: "any",
    ...patch,
  }
}

describe("toProxmoxRules", () => {
  it("sends ports with their protocol", () => {
    expect(toProxmoxRules(rule({ portRange: "443" }), context)).toEqual([
      { action: "ACCEPT", dport: "443", enable: 1, proto: "tcp", type: "in" },
    ])
  })

  it("splits any protocol with ports into a TCP and a UDP rule", () => {
    const rules = toProxmoxRules(
      rule({
        action: "DROP",
        comment: "Block 8080",
        portRange: "8080",
        protocol: "any",
      }),
      context,
    )
    expect(rules).toEqual([
      {
        action: "DROP",
        comment: "Block 8080",
        dport: "8080",
        enable: 1,
        proto: "tcp",
        type: "in",
      },
      {
        action: "DROP",
        comment: "Block 8080",
        dport: "8080",
        enable: 1,
        proto: "udp",
        type: "in",
      },
    ])
  })

  it("keeps any protocol without ports as one rule without a protocol", () => {
    const [only, ...rest] = toProxmoxRules(rule({ protocol: "any" }), context)
    expect(rest).toEqual([])
    expect(only).toMatchObject({ dport: undefined, proto: undefined })
  })

  it("ignores ports on ICMP rules", () => {
    expect(
      toProxmoxRules(rule({ portRange: "22", protocol: "icmp" }), context),
    ).toEqual([{ action: "ACCEPT", enable: 1, proto: "icmp", type: "in" }])
  })

  it("writes ranges saved with a dash the way Proxmox expects", () => {
    const [only] = toProxmoxRules(rule({ portRange: "8000-8080" }), context)
    expect(only?.dport).toBe("8000:8080")
  })

  it("uses the organization's IPSet for org sources", () => {
    const [only] = toProxmoxRules(rule({ sourceType: "org" }), context)
    expect(only?.source).toBe("+org_org1")
  })
})
