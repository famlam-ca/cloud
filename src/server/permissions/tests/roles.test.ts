import { describe, expect, it } from "vite-plus/test"

import { roleChangeDenial } from "../manage"
import {
  EDITABLE_SYSTEM_ROLES,
  isEditableSystemRole,
  isSystemRole,
  withPrerequisites,
} from "../roles"

describe("withPrerequisites", () => {
  it("adds every prerequisite, transitively", () => {
    expect(withPrerequisites(["firewall:write"])).toEqual([
      "firewall:read",
      "firewall:write",
      "instance:read",
    ])
  })

  it("removes duplicates and leaves complete sets alone", () => {
    const set = withPrerequisites(["instance:read", "instance:read"])
    expect(set).toEqual(["instance:read"])
    expect(withPrerequisites(set)).toEqual(set)
  })
})

describe("editable roles", () => {
  it("never makes owner or admin editable", () => {
    expect(isEditableSystemRole("owner")).toBe(false)
    expect(isEditableSystemRole("admin")).toBe(false)
    expect(EDITABLE_SYSTEM_ROLES.every((key) => isSystemRole(key))).toBe(true)
  })

  it("does not treat custom role ids as built-in", () => {
    expect(isSystemRole("0b9f-custom")).toBe(false)
    expect(isSystemRole("toString")).toBe(false)
  })
})

describe("roleChangeDenial", () => {
  const base = {
    granterMemberId: "g",
    granterRoles: ["owner"],
    ownerCount: 2,
    targetMemberId: "t",
    targetRoles: ["member"],
  }

  it("lets an owner change anyone else's role", () => {
    expect(roleChangeDenial(base)).toBeNull()
    expect(roleChangeDenial({ ...base, targetRoles: ["admin"] })).toBeNull()
    expect(roleChangeDenial({ ...base, targetRoles: ["owner"] })).toBeNull()
  })

  it("stops admins and members from changing roles", () => {
    expect(roleChangeDenial({ ...base, granterRoles: ["admin"] })).toBe(
      "only-owners-change-roles",
    )
    expect(roleChangeDenial({ ...base, granterRoles: ["member"] })).toBe(
      "only-owners-change-roles",
    )
  })

  it("stops owners from changing their own role", () => {
    expect(roleChangeDenial({ ...base, targetMemberId: "g" })).toBe(
      "cannot-change-own-role",
    )
  })

  it("keeps at least one owner", () => {
    expect(
      roleChangeDenial({ ...base, ownerCount: 1, targetRoles: ["owner"] }),
    ).toBe("last-owner")
  })
})
