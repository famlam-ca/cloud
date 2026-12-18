import type { Proxmox } from "proxmox-api"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { rebootInstance } from "@/modules/instances/services/instance"

vi.mock("@/env", () => ({ env: { PROXMOX_NODE: "node" } }))
vi.mock("@/lib/proxmox", () => ({}))
vi.mock("@/server/db", () => ({ db: {} }))
vi.mock("@/modules/instances/services/firewall", () => ({
  INSTANCE_FIREWALL_POLICY: {},
}))
vi.mock("@/modules/instances/services/firewall-address", () => ({}))

/** A VM that keeps running until the reboot task ends, then starts again. */
function fakeProxmox({
  exitstatus = "OK",
  taskPolls,
}: {
  exitstatus?: string
  taskPolls: number
}) {
  const calls: string[] = []
  let polls = 0
  let statusChecks = 0

  const client = {
    nodes: {
      $: () => ({
        qemu: {
          $: () => ({
            status: {
              current: {
                $get: async () => {
                  calls.push("status")
                  const isDown = polls >= taskPolls && statusChecks++ === 0
                  return { status: isDown ? "stopped" : "running", vmid: 100 }
                },
              },
              reboot: { $post: async () => "UPID:reboot" },
            },
          }),
        },
        tasks: {
          $: () => ({
            status: {
              $get: async () => {
                calls.push("task")
                polls++
                return polls >= taskPolls
                  ? { exitstatus, status: "stopped" }
                  : { status: "running" }
              },
            },
          }),
        },
      }),
    },
  }

  return { calls, proxmox: client as unknown as Proxmox.Api }
}

describe("rebootInstance", () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it("waits for the VM to go down before checking that it is running", async () => {
    const { calls, proxmox } = fakeProxmox({ taskPolls: 3 })
    const reboot = rebootInstance(proxmox, 100)
    await vi.runAllTimersAsync()

    expect(await reboot).toEqual({ vmid: 100 })
    expect(calls).toEqual(["task", "task", "task", "status", "status"])
  })

  it("fails when the VM does not shut down", async () => {
    const { proxmox } = fakeProxmox({
      exitstatus: "VM quit/powerdown failed",
      taskPolls: 1,
    })
    await expect(rebootInstance(proxmox, 100)).rejects.toThrow(
      "VM quit/powerdown failed",
    )
  })
})
