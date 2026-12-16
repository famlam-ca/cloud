import { describe, expect, it, vi } from "vite-plus/test"

import {
  checksumFileUrls,
  findChecksum,
  imageFileName,
  imageFormatFromUrl,
  importFileName,
  nextFreeVmid,
  parseChecksum,
  suggestTemplateVmid,
} from "../helpers/template-image"
import { STARTER_TEMPLATES } from "../schemas/starter"

vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [9000, 9999] },
}))

const SHA256 = "a".repeat(64)
const SHA512 = "b".repeat(128)

describe("imageFormatFromUrl", () => {
  it("reads the format from the extension, treating .img as qcow2", () => {
    expect(imageFormatFromUrl("https://x.test/a/ubuntu.img")).toBe("qcow2")
    expect(imageFormatFromUrl("https://x.test/debian.QCOW2")).toBe("qcow2")
    expect(imageFormatFromUrl("https://x.test/disk.raw")).toBe("raw")
    expect(imageFormatFromUrl("https://x.test/disk.vmdk")).toBe("vmdk")
  })

  it("ignores query strings and rejects other files", () => {
    expect(imageFormatFromUrl("https://x.test/a.qcow2?sig=1")).toBe("qcow2")
    expect(imageFormatFromUrl("https://x.test/a.raw.xz")).toBeNull()
    expect(imageFormatFromUrl("https://x.test/a.iso")).toBeNull()
    expect(imageFormatFromUrl("https://x.test/")).toBeNull()
    expect(imageFormatFromUrl("not a url")).toBeNull()
  })

  it("knows every starter image", () => {
    for (const template of STARTER_TEMPLATES) {
      expect(imageFormatFromUrl(template.imageUrl)).toBe("qcow2")
    }
  })
})

describe("imageFileName", () => {
  it("decodes the last path segment", () => {
    expect(imageFileName("https://x.test/a/my%20image.qcow2")).toBe(
      "my image.qcow2",
    )
  })
})

describe("parseChecksum", () => {
  it("infers the algorithm from the digest length", () => {
    expect(parseChecksum(SHA256)).toEqual({
      algorithm: "sha256",
      value: SHA256,
    })
    expect(parseChecksum(` ${SHA512.toUpperCase()} `)).toEqual({
      algorithm: "sha512",
      value: SHA512,
    })
  })

  it("accepts a matching algorithm prefix", () => {
    expect(parseChecksum(`sha256:${SHA256}`)?.algorithm).toBe("sha256")
    expect(parseChecksum(`SHA512=${SHA512}`)?.algorithm).toBe("sha512")
  })

  it("rejects a mismatched prefix, odd lengths and non-hex", () => {
    expect(parseChecksum(`sha512:${SHA256}`)).toBeNull()
    expect(parseChecksum("abc123")).toBeNull()
    expect(parseChecksum("z".repeat(64))).toBeNull()
    expect(parseChecksum("md5:" + "a".repeat(32))).toBeNull()
  })
})

describe("findChecksum", () => {
  it("reads GNU lists with binary markers (Ubuntu SHA256SUMS)", () => {
    const text = [
      `${"c".repeat(64)} *resolute-server-cloudimg-arm64.img`,
      `${SHA256} *resolute-server-cloudimg-amd64.img`,
    ].join("\n")
    expect(findChecksum(text, "resolute-server-cloudimg-amd64.img")).toEqual({
      algorithm: "sha256",
      value: SHA256,
    })
  })

  it("reads GNU lists with two spaces (Debian SHA512SUMS)", () => {
    const text = `${SHA512}  debian-13-genericcloud-amd64.qcow2\r\n`
    expect(
      findChecksum(text, "debian-13-genericcloud-amd64.qcow2")?.algorithm,
    ).toBe("sha512")
  })

  it("reads BSD lists (Fedora, Rocky CHECKSUM)", () => {
    const text = [
      "# Generic-Base.x86_64.qcow2: 123 bytes",
      `SHA256 (Rocky-10-GenericCloud.latest.x86_64.qcow2) = ${SHA256}`,
    ].join("\n")
    expect(
      findChecksum(text, "Rocky-10-GenericCloud.latest.x86_64.qcow2"),
    ).toEqual({ algorithm: "sha256", value: SHA256 })
  })

  it("matches on the file name only, never a prefix of it", () => {
    const text = `${SHA256}  ./images/disk.qcow2`
    expect(findChecksum(text, "disk.qcow2")?.value).toBe(SHA256)
    expect(findChecksum(text, "isk.qcow2")).toBeNull()
    expect(findChecksum(text, "other.qcow2")).toBeNull()
  })
})

describe("checksumFileUrls", () => {
  it("points next to the image", () => {
    expect(
      checksumFileUrls("https://x.test/trixie/latest/debian.qcow2"),
    ).toEqual([
      "https://x.test/trixie/latest/SHA512SUMS",
      "https://x.test/trixie/latest/SHA256SUMS",
      "https://x.test/trixie/latest/CHECKSUM",
    ])
  })
})

describe("nextFreeVmid", () => {
  it("takes the first free VMID after the current one", () => {
    expect(nextFreeVmid([9000, 9001], [9000, 9999], 9000)).toBe(9002)
  })

  it("wraps around to the start of the range", () => {
    expect(nextFreeVmid([9000, 9002], [9000, 9002], 9002)).toBe(9001)
  })

  it("starts at the bottom of the range without a hint", () => {
    expect(nextFreeVmid([], [100, 200])).toBe(100)
  })

  it("returns null when the range is full", () => {
    expect(nextFreeVmid([1, 2, 3], [1, 3], 1)).toBeNull()
  })
})

describe("suggestTemplateVmid", () => {
  it("counts up from the catalog's highest VMID", () => {
    expect(suggestTemplateVmid([9000, 9100], [], [9000, 9999])).toBe(9101)
  })

  it("skips VMIDs taken in Proxmox or by builds", () => {
    expect(suggestTemplateVmid([9000], [9001, 9002], [9000, 9999])).toBe(9003)
  })

  it("ignores catalog VMIDs outside the range", () => {
    expect(suggestTemplateVmid([100, 9000], [], [9000, 9999])).toBe(9001)
  })

  it("starts at the bottom of an empty range and wraps when at the top", () => {
    expect(suggestTemplateVmid([], [9000], [9000, 9999])).toBe(9001)
    expect(suggestTemplateVmid([9999], [], [9000, 9999])).toBe(9000)
    expect(suggestTemplateVmid([1, 2], [], [1, 2])).toBeNull()
  })
})

describe("importFileName", () => {
  it("is unique per build and keeps the format", () => {
    expect(importFileName("debian-13", "0123456789abcdef", "qcow2")).toBe(
      "debian-13-01234567.qcow2",
    )
  })
})
