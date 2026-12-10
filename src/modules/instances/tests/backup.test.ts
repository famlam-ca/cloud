import { describe, expect, it } from "vite-plus/test"

import {
  backupActivity,
  backupNowBlocker,
  formatBackupSize,
} from "@/modules/instances/helpers/backup"

const idle = {
  configured: true,
  enabled: true,
  lastStatus: "completed" as const,
  pending: null,
}

describe("formatBackupSize", () => {
  it("picks a readable unit", () => {
    expect(formatBackupSize(0)).toBe("0 B")
    expect(formatBackupSize(512)).toBe("512 B")
    expect(formatBackupSize(1536)).toBe("1.5 KB")
    expect(formatBackupSize(4.25 * 1024 ** 3)).toBe("4.3 GB")
    expect(formatBackupSize(250 * 1024 ** 2)).toBe("250 MB")
  })
})

describe("backupActivity", () => {
  it("prefers the queue state over the database", () => {
    expect(backupActivity({ lastStatus: "completed", pending: "queued" })).toBe(
      "queued",
    )
    expect(backupActivity({ lastStatus: null, pending: "running" })).toBe(
      "running",
    )
  })

  it("falls back to the database while the worker hands over", () => {
    expect(backupActivity({ lastStatus: "running", pending: null })).toBe(
      "running",
    )
    expect(backupActivity({ lastStatus: "failed", pending: null })).toBe("idle")
  })
})

describe("backupNowBlocker", () => {
  it("allows a backup of an idle, enabled, running or stopped instance", () => {
    expect(backupNowBlocker(idle, "running")).toBeNull()
    expect(backupNowBlocker(idle, "stopped")).toBeNull()
  })

  it("explains why a backup cannot start", () => {
    expect(backupNowBlocker({ ...idle, configured: false }, "running")).toMatch(
      /not available/,
    )
    expect(backupNowBlocker({ ...idle, enabled: false }, "running")).toMatch(
      /Turn on/,
    )
    expect(backupNowBlocker({ ...idle, pending: "queued" }, "running")).toMatch(
      /in progress/,
    )
    expect(backupNowBlocker(idle, "provisioning")).toMatch(/running or stopped/)
  })
})
