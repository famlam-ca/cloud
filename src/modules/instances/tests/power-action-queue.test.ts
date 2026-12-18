import { randomUUID } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { addPowerActionJob } from "@/modules/instances/queues/power-action-queue"

interface AddOptions {
  deduplication?: { id: string }
  jobId?: string
}

const fake = vi.hoisted(() => ({ added: [] as AddOptions[] }))

vi.mock("@/env", () => ({
  env: {
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
  },
}))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("bullmq", () => ({
  createNodeRedisClient: () => ({}),
  Queue: class {
    async add(_name: string, _data: unknown, options: AddOptions) {
      fake.added.push(options)
      return { id: String(fake.added.length) }
    }
  },
}))

describe("addPowerActionJob", () => {
  beforeEach(() => {
    fake.added = []
  })

  it("sets no job id, so a finished job never blocks the next request", async () => {
    await addPowerActionJob({ action: "reboot", instanceId: randomUUID() })
    expect(fake.added[0]).not.toHaveProperty("jobId")
  })

  it("only treats the same action on the same instance as a repeat", async () => {
    const instanceId = randomUUID()
    await addPowerActionJob({ action: "reboot", instanceId })
    await addPowerActionJob({ action: "reboot", instanceId })
    await addPowerActionJob({ action: "stop", instanceId })
    await addPowerActionJob({ action: "reboot", instanceId: randomUUID() })

    const ids = fake.added.map((options) => options.deduplication?.id)
    expect(ids[0]).toBeTruthy()
    expect(ids[1]).toBe(ids[0])
    expect(new Set(ids).size).toBe(3)
  })
})
