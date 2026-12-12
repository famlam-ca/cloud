import type { Proxmox } from "proxmox-api"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import type { FirewallRuleFields } from "@/modules/instances/schemas/firewall-rule"
import {
  createProxmoxSecurityGroup,
  deleteProxmoxSecurityGroup,
  syncProxmoxSecurityGroup,
} from "@/modules/security-groups/services/proxmox-group"

vi.mock("@/env", () => ({ env: { PROXMOX_NODE: "node" } }))

/**
 * A Proxmox cluster firewall: security groups whose rule lists behave like the
 * real endpoints (GET lists with `pos`, POST inserts at position 0, DELETE by
 * position, deleting a group that still has rules fails).
 */
function fakeProxmox() {
  const groups = new Map<string, Record<string, unknown>[]>()
  const ipsets = new Set<string>()
  const calls: string[] = []

  const api = {
    cluster: {
      firewall: {
        groups: {
          $: (group: string) => ({
            $: (pos: string) => ({
              $delete: async () => {
                calls.push(`delete-rule ${group} ${pos}`)
                groups.get(group)?.splice(Number(pos), 1)
                return null
              },
            }),
            $delete: async () => {
              calls.push(`delete-group ${group}`)
              if ((groups.get(group) ?? []).length > 0) {
                throw new Error(`Security group '${group}' is not empty`)
              }
              groups.delete(group)
              return null
            },
            $get: async () =>
              (groups.get(group) ?? [])
                .map((rule, pos) => ({ ...rule, pos }))
                .reverse(),
            $post: async (rule: Record<string, unknown>) => {
              const rules = groups.get(group)
              if (!rules) throw new Error(`no such security group '${group}'`)
              rules.unshift(rule)
              return null
            },
          }),
          $get: async () => [...groups.keys()].map((group) => ({ group })),
          $post: async ({ group }: { group: string }) => {
            calls.push(`create-group ${group}`)
            if (groups.has(group)) {
              throw new Error(`security group '${group}' already exists`)
            }
            groups.set(group, [])
            return null
          },
        },
        ipset: {
          $post: async ({ name }: { name: string }) => {
            if (ipsets.has(name)) throw new Error("already exists")
            ipsets.add(name)
            return null
          },
        },
      },
    },
  }

  return { api: api as unknown as Proxmox.Api, calls, groups, ipsets }
}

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

describe("Proxmox security groups", () => {
  let fake: ReturnType<typeof fakeProxmox>

  beforeEach(() => {
    fake = fakeProxmox()
  })

  it("creates an empty group under a valid generated name", async () => {
    const name = await createProxmoxSecurityGroup(fake.api, "group-id")
    expect(name).toMatch(/^sg[a-z2-7]{12}$/)
    expect(fake.groups.get(name)).toEqual([])
  })

  it("writes the rules in order, translated like instance rules", async () => {
    fake.groups.set("sgtest", [{ action: "DROP", comment: "stale" }])

    await syncProxmoxSecurityGroup(fake.api, {
      organizationId: "ORG1",
      pveName: "sgtest",
      rules: [
        rule({ comment: "web", portRange: "443" }),
        rule({ protocol: "icmp", sourceType: "org" }),
        rule({
          action: "DROP",
          enabled: false,
          protocol: "any",
          sourceCidr: "198.51.100.0/24",
          sourceType: "cidr",
        }),
      ],
      securityGroupId: "group-id",
    })

    expect(fake.groups.get("sgtest")).toEqual([
      {
        action: "ACCEPT",
        comment: "web",
        dport: "443",
        enable: 1,
        proto: "tcp",
        source: undefined,
        type: "in",
      },
      {
        action: "ACCEPT",
        comment: undefined,
        dport: undefined,
        enable: 1,
        proto: "icmp",
        source: "+org_org1",
        type: "in",
      },
      {
        action: "DROP",
        comment: undefined,
        dport: undefined,
        enable: 0,
        proto: undefined,
        source: "198.51.100.0/24",
        type: "in",
      },
    ])
    // the "org" rule needs the organization's IPSet
    expect(fake.ipsets).toEqual(new Set(["org_org1"]))
  })

  it("only ensures the IPSet when a rule uses it", async () => {
    fake.groups.set("sgtest", [])
    await syncProxmoxSecurityGroup(fake.api, {
      organizationId: "org1",
      pveName: "sgtest",
      rules: [rule({})],
      securityGroupId: "group-id",
    })
    expect(fake.ipsets.size).toBe(0)
  })

  it("recreates a group that went missing", async () => {
    await syncProxmoxSecurityGroup(fake.api, {
      organizationId: "org1",
      pveName: "sgmissing",
      rules: [rule({ comment: "a" })],
      securityGroupId: "group-id",
    })
    expect(fake.groups.get("sgmissing")).toHaveLength(1)
  })

  it("refuses invalid rules before touching Proxmox", async () => {
    fake.groups.set("sgtest", [{ comment: "keep" }])
    await expect(
      syncProxmoxSecurityGroup(fake.api, {
        organizationId: "org1",
        pveName: "sgtest",
        rules: [rule({ sourceType: "cidr" })],
        securityGroupId: "group-id",
      }),
    ).rejects.toThrow()
    expect(fake.groups.get("sgtest")).toEqual([{ comment: "keep" }])
  })

  it("empties a group before deleting it", async () => {
    fake.groups.set("sgtest", [{ comment: "a" }, { comment: "b" }])

    await deleteProxmoxSecurityGroup(fake.api, "sgtest")

    expect(fake.groups.has("sgtest")).toBe(false)
    expect(fake.calls).toEqual([
      "delete-rule sgtest 1",
      "delete-rule sgtest 0",
      "delete-group sgtest",
    ])
  })

  it("treats a group that is already gone as deleted", async () => {
    await expect(
      deleteProxmoxSecurityGroup(fake.api, "sgnothere"),
    ).resolves.toBeUndefined()
    expect(fake.calls).toEqual([])
  })
})
