import { describe, expect, it } from "vite-plus/test"

import type { AccessInput } from "../resolve"
import {
  accessibleInstanceIds,
  can,
  effectivePermissions,
  instanceFilter,
} from "../resolve"
import { SYSTEM_ROLE_PERMISSIONS } from "../roles"

const A = "instance-a"
const B = "instance-b"

function input(overrides: Partial<AccessInput> = {}): AccessInput {
  return {
    bindings: [],
    memberRoles: ["member"],
    overrides: [],
    roles: SYSTEM_ROLE_PERMISSIONS,
    ...overrides,
  }
}

describe("org-wide roles", () => {
  it("gives a plain member only what the member role contains", () => {
    const access = input()
    expect(can(access, "instance:create")).toBe(false)
    expect(can(access, "instance:read")).toBe(true)
    expect(can(access, "sshKey:read")).toBe(true)
    expect(can(access, "audit:read")).toBe(false)
  })

  it("applies an org-wide role to every instance", () => {
    const access = input({ memberRoles: ["admin"] })
    expect(can(access, "firewall:write", A)).toBe(true)
    expect(can(access, "firewall:write", B)).toBe(true)
    expect(can(access, "instance:read")).toBe(true)
  })

  it("supports several roles at once (comma separated in member.role)", () => {
    const access = input({
      memberRoles: ["member"],
      roles: {
        ...SYSTEM_ROLE_PERMISSIONS,
        auditor: ["audit:read", "activity:read"],
      },
    })
    expect(can(access, "audit:read")).toBe(false)
    const withAuditor = { ...access, memberRoles: ["member", "auditor"] }
    expect(can(withAuditor, "audit:read")).toBe(true)
  })

  it("ignores unknown roles and unknown permission strings", () => {
    const access = input({
      memberRoles: ["ghost", "weird"],
      roles: { weird: ["not:a-permission", "instance:read"] },
    })
    expect(can(access, "instance:read")).toBe(true)
    expect(effectivePermissions(access).size).toBe(1)
  })
})

describe("instance-scoped bindings", () => {
  const access = input({
    bindings: [{ instanceId: A, role: "instance-owner" }],
  })

  it("grants the role on that instance only", () => {
    expect(can(access, "firewall:write", B)).toBe(false)
    expect(can(access, "firewall:write", A)).toBe(true)
    expect(can(access, "instance:power", A)).toBe(true)
    expect(can(access, "instance:read", B)).toBe(true)
  })

  it("does not grant org-wide access", () => {
    expect(can(access, "instance:read")).toBe(true)
    expect(can(access, "firewall:write")).toBe(false)
  })

  it("keeps the org-wide role grants too", () => {
    expect(can(access, "instance:create")).toBe(false)
  })

  it("never applies org-only permissions to an instance", () => {
    const sneaky = input({
      bindings: [{ instanceId: A, role: "everything" }],
      roles: { everything: ["instance:create", "instance:read"] },
    })
    expect(can(sneaky, "instance:create")).toBe(false)
    expect(can(sneaky, "instance:create", A)).toBe(false)
    expect(can(sneaky, "instance:read", A)).toBe(true)
  })

  it("lets an org-wide binding behave like an org-wide role", () => {
    const orgBinding = input({
      bindings: [{ instanceId: null, role: "instance-owner" }],
    })
    expect(can(orgBinding, "firewall:write", A)).toBe(true)
    expect(can(orgBinding, "firewall:write", B)).toBe(true)
  })
})

describe("overrides", () => {
  it("lets an allow override add a single permission", () => {
    const access = input({
      overrides: [
        { effect: "allow", instanceId: null, permission: "audit:read" },
      ],
    })
    expect(can(access, "audit:read")).toBe(true)
  })

  it("scopes an allow override to one instance", () => {
    const access = input({
      overrides: [
        { effect: "allow", instanceId: A, permission: "instance:read" },
        { effect: "allow", instanceId: A, permission: "instance:power" },
      ],
    })
    expect(can(access, "instance:power", A)).toBe(true)
    expect(can(access, "instance:power", B)).toBe(false)
  })

  it("makes a deny override beat a role grant", () => {
    const access = input({
      memberRoles: ["admin"],
      overrides: [
        { effect: "deny", instanceId: null, permission: "firewall:write" },
      ],
    })
    expect(can(access, "firewall:write", A)).toBe(false)
    expect(can(access, "firewall:read", A)).toBe(true)
  })

  it("makes a deny override beat an allow override", () => {
    const access = input({
      overrides: [
        { effect: "allow", instanceId: null, permission: "audit:read" },
        { effect: "deny", instanceId: null, permission: "audit:read" },
      ],
    })
    expect(can(access, "audit:read")).toBe(false)
  })

  it("applies an instance-scoped deny to that instance only", () => {
    const access = input({
      memberRoles: ["admin"],
      overrides: [
        { effect: "deny", instanceId: B, permission: "instance:power" },
      ],
    })
    expect(can(access, "instance:power", A)).toBe(true)
    expect(can(access, "instance:power", B)).toBe(false)
  })

  it("lets an org-wide deny beat an instance-scoped binding", () => {
    const access = input({
      bindings: [{ instanceId: A, role: "instance-owner" }],
      overrides: [
        { effect: "deny", instanceId: null, permission: "firewall:write" },
      ],
    })
    expect(can(access, "firewall:write", A)).toBe(false)
    expect(can(access, "firewall:read", A)).toBe(true)
  })
})

describe("prerequisites (requires)", () => {
  it("switches off dependents when instance:read is denied", () => {
    const access = input({
      bindings: [{ instanceId: A, role: "instance-owner" }],
      overrides: [
        { effect: "deny", instanceId: A, permission: "instance:read" },
      ],
    })
    expect(can(access, "instance:read", A)).toBe(false)
    expect(can(access, "firewall:read", A)).toBe(false)
    expect(can(access, "firewall:write", A)).toBe(false)
    expect(can(access, "instance:power", A)).toBe(false)
  })

  it("ignores a grant whose prerequisite is missing", () => {
    const access = input({
      overrides: [
        { effect: "allow", instanceId: A, permission: "firewall:write" },
      ],
    })
    expect(can(access, "firewall:write", A)).toBe(false)
  })

  it("follows chains of prerequisites", () => {
    const access = input({
      memberRoles: ["admin"],
      overrides: [
        { effect: "deny", instanceId: null, permission: "firewall:read" },
      ],
    })
    expect(can(access, "firewall:write", A)).toBe(false)
    expect(can(access, "instance:read", A)).toBe(true)
  })
})

describe("owners", () => {
  it("get everything and cannot be locked out by overrides", () => {
    const access = input({
      memberRoles: ["owner"],
      overrides: [
        { effect: "deny", instanceId: null, permission: "instance:read" },
        { effect: "deny", instanceId: A, permission: "firewall:write" },
      ],
    })
    expect(can(access, "instance:read")).toBe(true)
    expect(can(access, "firewall:write", A)).toBe(true)
    expect(can(access, "audit:read")).toBe(true)
  })

  it("still respects permission scopes", () => {
    const access = input({ memberRoles: ["owner"] })
    expect(can(access, "instance:create", A)).toBe(false)
    expect(can(access, "instance:create")).toBe(true)
  })
})

describe("accessibleInstanceIds", () => {
  it("returns only the instances the permission applies to", () => {
    const access = input({
      bindings: [{ instanceId: A, role: "instance-owner" }],
    })
    expect(accessibleInstanceIds(access, "instance:read", [A, B])).toEqual([
      A,
      B,
    ])
  })

  it("returns every instance for an org-wide grant minus denies", () => {
    const access = input({
      memberRoles: ["admin"],
      overrides: [
        { effect: "deny", instanceId: B, permission: "instance:read" },
      ],
    })
    expect(accessibleInstanceIds(access, "instance:read", [A, B])).toEqual([A])
  })
})

describe("instanceFilter", () => {
  it("is 'some' with only the bound instances without org-wide access", () => {
    const access = input({
      bindings: [{ instanceId: A, role: "instance-owner" }],
      memberRoles: [],
    })
    expect(instanceFilter(access, "instance:read")).toEqual({
      ids: [A],
      kind: "some",
    })
  })

  it("is 'some' with nothing when the member has no instance access", () => {
    expect(instanceFilter(input({ memberRoles: [] }), "instance:read")).toEqual(
      { ids: [], kind: "some" },
    )
  })

  it("is 'all' for an org-wide grant", () => {
    expect(
      instanceFilter(input({ memberRoles: ["admin"] }), "instance:read"),
    ).toEqual({ exceptIds: [], kind: "all" })
  })

  it("lists instance-scoped denies as exceptions to an org-wide grant", () => {
    const access = input({
      memberRoles: ["admin"],
      overrides: [
        { effect: "deny", instanceId: B, permission: "instance:read" },
      ],
    })
    expect(instanceFilter(access, "instance:read")).toEqual({
      exceptIds: [B],
      kind: "all",
    })
  })

  it("excludes bound instances where the permission is denied", () => {
    const access = input({
      bindings: [
        { instanceId: A, role: "instance-owner" },
        { instanceId: B, role: "instance-owner" },
      ],
      memberRoles: [],
      overrides: [
        { effect: "deny", instanceId: B, permission: "instance:read" },
      ],
    })
    expect(instanceFilter(access, "instance:read")).toEqual({
      ids: [A],
      kind: "some",
    })
  })

  it("shows nothing when an org-wide deny beats an instance binding", () => {
    const access = input({
      bindings: [{ instanceId: A, role: "instance-owner" }],
      overrides: [
        { effect: "deny", instanceId: null, permission: "instance:read" },
      ],
    })
    expect(instanceFilter(access, "instance:read")).toEqual({
      ids: [],
      kind: "some",
    })
  })
})
