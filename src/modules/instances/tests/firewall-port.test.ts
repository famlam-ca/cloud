import { describe, expect, it } from "vite-plus/test"

import {
  formatPortRange,
  parsePortRange,
} from "@/modules/instances/helpers/firewall-port"

describe("parsePortRange", () => {
  it("treats empty input as all ports", () => {
    expect(parsePortRange("")).toEqual({ value: null })
    expect(parsePortRange("   ")).toEqual({ value: null })
  })

  it("accepts a single port", () => {
    expect(parsePortRange(" 443 ")).toEqual({ value: "443" })
  })

  it("writes ranges the way Proxmox expects", () => {
    expect(parsePortRange("8000-8080")).toEqual({ value: "8000:8080" })
    expect(parsePortRange("8000:8080")).toEqual({ value: "8000:8080" })
    expect(parsePortRange("8000 - 8080")).toEqual({ value: "8000:8080" })
  })

  it("collapses a range of one port", () => {
    expect(parsePortRange("22-22")).toEqual({ value: "22" })
  })

  it("accepts comma separated lists", () => {
    expect(parsePortRange("80, 443,8000-8080")).toEqual({
      value: "80,443,8000:8080",
    })
  })

  it("rejects anything that is not a port", () => {
    expect(parsePortRange("http")).toHaveProperty("error")
    expect(parsePortRange("80,")).toHaveProperty("error")
    expect(parsePortRange("80-")).toHaveProperty("error")
    expect(parsePortRange("-1")).toHaveProperty("error")
  })

  it("rejects ports outside 1-65535", () => {
    expect(parsePortRange("0")).toHaveProperty("error")
    expect(parsePortRange("65536")).toHaveProperty("error")
    expect(parsePortRange("65535")).toEqual({ value: "65535" })
  })

  it("rejects ranges that end before they start", () => {
    expect(parsePortRange("9000-8000")).toHaveProperty("error")
  })
})

describe("formatPortRange", () => {
  it("shows ranges with a dash and spaces after commas", () => {
    expect(formatPortRange("80,443,8000:8080")).toBe("80, 443, 8000–8080")
  })
})
