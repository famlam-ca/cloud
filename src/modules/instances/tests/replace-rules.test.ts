import { describe, expect, it, vi } from "vite-plus/test"

import type {
  ProxmoxFirewallRuleInput,
  ProxmoxRuleTarget,
} from "@/modules/instances/services/firewall"
import { replaceRules } from "@/modules/instances/services/firewall"

vi.mock("@/env", () => ({ env: { PROXMOX_NODE: "node" } }))

/**
 * Behaves like a Proxmox rule list (VM rules and security group rules share
 * the implementation): GET lists rules with `pos` (here newest first, to make
 * sure order is never taken from the listing), POST inserts at position 0 and
 * DELETE removes by position, shifting the ones after it.
 */
function fakeTarget(initial: ProxmoxFirewallRuleInput[] = []) {
  let rules = [...initial]
  const target: ProxmoxRuleTarget = {
    async create(rule) {
      rules.unshift(rule)
      return null
    },
    async list() {
      return rules.map((rule, pos) => ({ ...rule, pos })).reverse()
    },
    async remove(pos) {
      if (pos >= rules.length) throw new Error(`no rule at position ${pos}`)
      rules = rules.filter((_, idx) => idx !== pos)
      return null
    },
  }
  return { current: () => rules, target }
}

function rule(comment: string): ProxmoxFirewallRuleInput {
  return { action: "ACCEPT", comment, enable: 1, type: "in" }
}

describe("replaceRules", () => {
  it("leaves exactly the new rules, in the given order", async () => {
    const fake = fakeTarget([rule("old 1"), rule("old 2"), rule("old 3")])
    const next = [
      rule("a"),
      {
        action: "sgabc",
        comment: "group",
        enable: 1 as const,
        type: "group" as const,
      },
      rule("b"),
    ]

    await replaceRules(fake.target, next)

    expect(fake.current()).toEqual(next)
  })

  it("empties the list", async () => {
    const fake = fakeTarget([rule("old 1"), rule("old 2")])
    await replaceRules(fake.target, [])
    expect(fake.current()).toEqual([])
  })

  it("ignores rules that disappeared while deleting", async () => {
    const fake = fakeTarget([rule("old")])
    const { target } = fake
    const gone: ProxmoxRuleTarget = {
      ...target,
      remove: async () => {
        throw new Error("no such rule")
      },
    }
    await expect(replaceRules(gone, [rule("a")])).resolves.toBeUndefined()
  })

  it("keeps the given rules on top when Proxmox rejects one", async () => {
    const fake = fakeTarget([rule("old")])
    const { target } = fake
    const rejecting: ProxmoxRuleTarget = {
      ...target,
      async create(next) {
        if (next.comment === "bad") throw new Error("invalid rule")
        return target.create(next)
      },
    }
    const operator = rule("operator")

    await expect(
      replaceRules(
        rejecting,
        [operator, rule("bad"), rule("block ssh"), rule("platform")],
        { keepOnFailure: [operator] },
      ),
    ).rejects.toThrow("invalid rule")

    expect(fake.current().map((r) => r.comment)).toEqual([
      "operator",
      "block ssh",
      "platform",
    ])
  })
})
