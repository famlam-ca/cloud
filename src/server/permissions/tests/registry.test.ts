import { describe, expect, it } from "vite-plus/test"

import {
  PERMISSION_KEYS,
  getRequiredPermissions,
  isPermissionKey,
  permissionAppliesTo,
  splitPermission,
  toStatements,
} from "../registry"
import { SYSTEM_ROLE_PERMISSIONS } from "../roles"

describe("registry invariants", () => {
  it("only requires permissions that exist", () => {
    for (const key of PERMISSION_KEYS) {
      for (const required of getRequiredPermissions(key)) {
        expect(isPermissionKey(required)).toBe(true)
      }
    }
  })

  it("never requires a permission that can't apply wherever the dependent does", () => {
    for (const key of PERMISSION_KEYS) {
      for (const required of getRequiredPermissions(key)) {
        for (const scope of ["org", "instance"] as const) {
          if (permissionAppliesTo(key, scope)) {
            expect(
              permissionAppliesTo(required, scope),
              `${key} requires ${required}, which has no ${scope} scope`,
            ).toBe(true)
          }
        }
      }
    }
  })

  it("has no prerequisite cycles", () => {
    for (const key of PERMISSION_KEYS) {
      const seen = new Set<string>()
      const stack = [...getRequiredPermissions(key)]
      while (stack.length > 0) {
        const next = stack.pop()
        if (!next) continue
        expect(next, `${key} depends on itself`).not.toBe(key)
        if (seen.has(next)) continue
        seen.add(next)
        stack.push(...getRequiredPermissions(next))
      }
    }
  })

  it("uses resource:action keys", () => {
    for (const key of PERMISSION_KEYS) {
      const [resource, action] = splitPermission(key)
      expect(resource.length).toBeGreaterThan(0)
      expect(action.length).toBeGreaterThan(0)
    }
  })
})

describe("system roles", () => {
  it("only contain permissions that exist", () => {
    for (const permissions of Object.values(SYSTEM_ROLE_PERMISSIONS)) {
      for (const key of permissions) expect(isPermissionKey(key)).toBe(true)
    }
  })

  it("include the prerequisites of everything they grant", () => {
    for (const [role, permissions] of Object.entries(SYSTEM_ROLE_PERMISSIONS)) {
      const set = new Set<string>(permissions)
      for (const key of permissions) {
        for (const required of getRequiredPermissions(key)) {
          expect(set.has(required), `${role}: ${key} needs ${required}`).toBe(
            true,
          )
        }
      }
    }
  })
})

describe("toStatements", () => {
  it("groups actions under their resource", () => {
    expect(
      toStatements(["instance:read", "instance:power", "firewall:read"]),
    ).toEqual({ firewall: ["read"], instance: ["read", "power"] })
  })
})
