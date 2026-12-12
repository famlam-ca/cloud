import { describe, expect, it } from "vite-plus/test"

import {
  generatePveSecurityGroupName,
  isValidPveSecurityGroupName,
} from "@/modules/security-groups/helpers/pve-name"

describe("generatePveSecurityGroupName", () => {
  it("fits Proxmox's security group name format", () => {
    for (let i = 0; i < 200; i++) {
      const name = generatePveSecurityGroupName()
      expect(name).toMatch(/^sg[a-z2-7]{12}$/)
      expect(name.length).toBeLessThanOrEqual(18)
      expect(isValidPveSecurityGroupName(name)).toBe(true)
    }
  })

  it("maps random bytes onto lowercase base32", () => {
    const bytes = [0, 25, 26, 31, 32, 255, 0, 0, 0, 0, 0, 1]
    const name = generatePveSecurityGroupName(() => Uint8Array.from(bytes))
    expect(name).toBe("sgaz27a7aaaaab")
  })
})

describe("isValidPveSecurityGroupName", () => {
  it("matches Proxmox's rules", () => {
    expect(isValidPveSecurityGroupName("sg")).toBe(true)
    expect(isValidPveSecurityGroupName("Web_server-1")).toBe(true)
    expect(isValidPveSecurityGroupName("a".repeat(18))).toBe(true)

    expect(isValidPveSecurityGroupName("s")).toBe(false)
    expect(isValidPveSecurityGroupName("a".repeat(19))).toBe(false)
    expect(isValidPveSecurityGroupName("1sg")).toBe(false)
    expect(isValidPveSecurityGroupName("sg.web")).toBe(false)
    expect(isValidPveSecurityGroupName("sg web")).toBe(false)
  })
})
