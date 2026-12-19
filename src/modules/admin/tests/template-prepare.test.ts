import { describe, expect, it } from "vite-plus/test"

import { buildSeedImage } from "@/modules/admin/helpers/seed-image"
import { seedFileFor } from "@/modules/admin/helpers/template-image"
import {
  SEED_LABEL,
  prepareSeedFiles,
} from "@/modules/admin/helpers/template-prepare"

const SECTOR = 2048

/** Reads the image back the way a kernel does: descriptor, root, files. */
function readImage(image: Buffer) {
  const volume = image.subarray(16 * SECTOR, 17 * SECTOR)
  const root = volume.readUInt32LE(156 + 2) * SECTOR
  const files: Record<string, string> = {}
  let offset = root
  while (image[offset]) {
    const length = image[offset] ?? 0
    const start = image.readUInt32LE(offset + 2) * SECTOR
    const size = image.readUInt32LE(offset + 10)
    const name = image.toString(
      "latin1",
      offset + 33,
      offset + 33 + (image[offset + 32] ?? 0),
    )
    if (name.endsWith(".;1")) {
      files[name.slice(0, -3).toLowerCase()] = image.toString(
        "utf8",
        start,
        start + size,
      )
    }
    offset += length
  }
  return {
    files,
    label: volume.toString("latin1", 40, 72).trim(),
    magic: volume.toString("latin1", 1, 6),
    sectors: volume.readUInt32LE(80),
  }
}

describe("buildSeedImage", () => {
  it("holds the files under the label cloud-init looks for", () => {
    const files = {
      "meta-data": "instance-id: ünïcode\n",
      "user-data": `#cloud-config\n${"x".repeat(5000)}`,
    }
    const image = buildSeedImage(SEED_LABEL, files)

    expect(readImage(image)).toEqual({
      files,
      label: "cidata",
      magic: "CD001",
      sectors: image.length / SECTOR,
    })
  })

  it("refuses more files than its directory holds", () => {
    const files = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`file-${i}`, ""]),
    )
    expect(() => buildSeedImage(SEED_LABEL, files)).toThrow(/Too many files/)
  })
})

describe("prepareSeedFiles", () => {
  const files = prepareSeedFiles("build-1")

  it("gives the VM its own instance ID and no account to sign in with", () => {
    expect(files["meta-data"]).toBe("instance-id: build-1\n")
    expect(files["user-data"]).toMatch(/^#cloud-config\nusers: \[\]\n/)
  })

  it("only powers off after the agent is there and the image is reset", () => {
    const script = files["user-data"]
    const order = [
      "cloud-init status --wait",
      "until has_agent",
      "exit 1",
      "cloud-init clean",
      "/etc/machine-id",
      "poweroff",
    ].map((step) => script.indexOf(step))
    expect(order).not.toContain(-1)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })
})

describe("seedFileFor", () => {
  it("names the seed disk after its image", () => {
    expect(seedFileFor("ubuntu-26.04-lts-1a2b3c4d.qcow2")).toBe(
      "ubuntu-26.04-lts-1a2b3c4d-seed.raw",
    )
    expect(seedFileFor("local:import/debian-13-1a2b3c4d.raw")).toBe(
      "local:import/debian-13-1a2b3c4d-seed.raw",
    )
  })
})
