import { describe, expect, it } from "vite-plus/test"

import { manageDenial, missingForGrant, roleRank } from "../manage"
import type { AccessInput } from "../resolve"
import { SYSTEM_ROLE_PERMISSIONS } from "../roles"

function access(overrides: Partial<AccessInput> = {}): AccessInput {
  return {
    bindings: [],
    memberRoles: ["admin"],
    overrides: [],
    roles: SYSTEM_ROLE_PERMISSIONS,
    ...overrides,
  }
}

describe("roleRank", () => {
  it("ranks owner above admin above everyone else", () => {
    expect(roleRank(["owner"])).toBeGreaterThan(roleRank(["admin"]))
    expect(roleRank(["admin"])).toBeGreaterThan(roleRank(["member"]))
    expect(roleRank(["member", "admin"])).toBe(roleRank(["admin"]))
    expect(roleRank(["something-custom"])).toBe(roleRank(["member"]))
  })
})

describe("manageDenial", () => {
  const base = { granterMemberId: "g", targetMemberId: "t" }

  it("lets an admin manage a plain member", () => {
    expect(
      manageDenial({
        ...base,
        granterRoles: ["admin"],
        targetRoles: ["member"],
      }),
    ).toBeNull()
  })

  it("lets an owner manage admins and members", () => {
    expect(
      manageDenial({
        ...base,
        granterRoles: ["owner"],
        targetRoles: ["admin"],
      }),
    ).toBeNull()
    expect(
      manageDenial({
        ...base,
        granterRoles: ["owner"],
        targetRoles: ["member"],
      }),
    ).toBeNull()
  })

  it("never lets anyone edit their own access", () => {
    expect(
      manageDenial({
        granterMemberId: "x",
        granterRoles: ["owner"],
        targetMemberId: "x",
        targetRoles: ["owner"],
      }),
    ).toBe("cannot-manage-self")
  })

  it("protects owners from everyone", () => {
    expect(
      manageDenial({
        ...base,
        granterRoles: ["owner"],
        targetRoles: ["owner"],
      }),
    ).toBe("target-is-owner")
    expect(
      manageDenial({
        ...base,
        granterRoles: ["admin"],
        targetRoles: ["owner"],
      }),
    ).toBe("target-is-owner")
  })

  it("stops admins from managing other admins", () => {
    expect(
      manageDenial({
        ...base,
        granterRoles: ["admin"],
        targetRoles: ["admin"],
      }),
    ).toBe("target-outranks-you")
  })

  it("stops plain members from managing anyone", () => {
    expect(
      manageDenial({
        ...base,
        granterRoles: ["member"],
        targetRoles: ["member"],
      }),
    ).toBe("target-outranks-you")
  })
})

describe("missingForGrant", () => {
  it("is empty when the granter holds everything in the role", () => {
    expect(
      missingForGrant({
        granter: access({ memberRoles: ["admin"] }),
        permissions: SYSTEM_ROLE_PERMISSIONS["instance-owner"],
      }),
    ).toEqual([])
  })

  it("lists what the granter lacks org-wide", () => {
    const granter = access({
      memberRoles: ["member"],
      overrides: [
        { effect: "allow", instanceId: null, permission: "instance:read" },
        { effect: "allow", instanceId: null, permission: "firewall:read" },
      ],
    })
    const missing = missingForGrant({
      granter,
      permissions: ["instance:read", "firewall:read", "firewall:write"],
    })
    expect(missing).toEqual(["firewall:write"])
  })

  it("only counts what the granter holds on that instance", () => {
    const granter = access({
      bindings: [{ instanceId: "a", role: "instance-owner" }],
      memberRoles: [],
    })
    expect(
      missingForGrant({
        granter,
        instanceId: "a",
        permissions: SYSTEM_ROLE_PERMISSIONS["instance-owner"],
      }),
    ).toEqual([])
    expect(
      missingForGrant({
        granter,
        instanceId: "b",
        permissions: ["instance:read"],
      }),
    ).toEqual(["instance:read"])
  })

  it("ignores permissions that can't apply at the scope", () => {
    const granter = access({ memberRoles: ["member"] })
    expect(
      missingForGrant({
        granter,
        instanceId: "a",
        permissions: ["instance:create"],
      }),
    ).toEqual([])
  })

  it("ignores unknown permission strings", () => {
    expect(
      missingForGrant({
        granter: access({ memberRoles: ["member"] }),
        permissions: ["not:real"],
      }),
    ).toEqual([])
  })
})
