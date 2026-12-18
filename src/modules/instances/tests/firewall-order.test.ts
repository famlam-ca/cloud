import { describe, expect, it } from "vite-plus/test"

import {
  composeInstanceRules,
  toSecurityGroupRef,
} from "@/modules/instances/helpers/firewall-order"
import type { ProxmoxDirectionalRuleInput } from "@/modules/instances/services/firewall"

function rule(comment: string): ProxmoxDirectionalRuleInput {
  return { action: "ACCEPT", comment, enable: 1, type: "in" }
}

const instanceRules = [rule("instance 1"), rule("instance 2")]
const operatorRules = [rule("operator ssh")]
const platformRules = [
  rule("platform org"),
  { ...rule("platform tenants"), action: "DROP" as const },
]
const groups = [
  { pveName: "sgaaaaaaaaaaaa", securityGroupId: "group-1" },
  { pveName: "sgbbbbbbbbbbbb", securityGroupId: "group-2" },
]

describe("toSecurityGroupRef", () => {
  it("jumps into the group by its Proxmox name", () => {
    expect(toSecurityGroupRef(groups[0])).toEqual({
      action: "sgaaaaaaaaaaaa",
      comment: "Security group group-1",
      enable: 1,
      type: "group",
    })
  })
})

describe("composeInstanceRules", () => {
  it("puts operator access first, then instance rules, groups in attach order and platform rules", () => {
    const rules = composeInstanceRules({
      groups,
      instanceRules,
      operatorRules,
      platformRules,
    })

    expect(rules.map((r) => r.comment)).toEqual([
      "operator ssh",
      "instance 1",
      "instance 2",
      "Security group group-1",
      "Security group group-2",
      "platform org",
      "platform tenants",
    ])
  })

  it("always ends with the platform rules", () => {
    const rules = composeInstanceRules({
      groups,
      instanceRules,
      operatorRules,
      platformRules,
    })
    expect(rules.slice(-platformRules.length)).toEqual(platformRules)
  })

  it("keeps disabled instance rules in place", () => {
    const disabled = { ...rule("off"), enable: 0 as const }
    const rules = composeInstanceRules({
      groups: [],
      instanceRules: [disabled],
      operatorRules,
      platformRules,
    })
    expect(rules[1]).toEqual(disabled)
  })

  it("works without groups or instance rules", () => {
    expect(
      composeInstanceRules({
        groups: [],
        instanceRules: [],
        operatorRules,
        platformRules,
      }),
    ).toEqual([...operatorRules, ...platformRules])
    expect(
      composeInstanceRules({
        groups,
        instanceRules: [],
        operatorRules,
        platformRules,
      }).map((r) => r.type),
    ).toEqual(["in", "group", "group", "in", "in"])
  })
})
