import { describe, expect, it } from "vite-plus/test"

import type {
  JobInstance,
  QueuedInstanceJob,
} from "@/modules/admin/helpers/instance-job"
import { pickInstanceJobs } from "@/modules/admin/helpers/instance-job"

const HOUR = 60 * 60 * 1000
const at = (hoursAgo: number) => new Date(1_800_000_000_000 - hoursAgo * HOUR)

function instance(overrides: Partial<JobInstance> = {}): JobInstance {
  return {
    backupEnabled: true,
    backupLastStatus: null,
    deletedAt: null,
    firewallSyncStatus: "synced",
    status: "running",
    ...overrides,
  }
}

function job(overrides: Partial<QueuedInstanceJob>): QueuedInstanceJob {
  return {
    ahead: 0,
    attemptsMade: 0,
    delayMs: 0,
    failedAt: null,
    failedReason: null,
    instanceId: "i",
    isFirst: false,
    jobId: "job",
    powerAction: null,
    queue: "provision",
    queuedAt: at(2),
    queuePaused: false,
    state: "waiting",
    ...overrides,
  }
}

function failed(overrides: Partial<QueuedInstanceJob>) {
  return job({
    attemptsMade: 3,
    failedAt: at(1),
    state: "failed",
    ...overrides,
  })
}

function pick(
  i: JobInstance,
  jobs: QueuedInstanceJob[],
  lastPowerRequestAt: Date | null = null,
) {
  return pickInstanceJobs(i, jobs, lastPowerRequestAt).map((j) => [
    j.jobId,
    j.action,
  ])
}

const deleted = instance({ deletedAt: at(5), status: "pending_deletion" })

describe("pickInstanceJobs", () => {
  it("offers a retry for failed provisioning", () => {
    expect(pick(instance({ status: "failed" }), [failed({})])).toEqual([
      ["job", "retry"],
    ])
  })

  it("never offers to provision a deleted or working instance again", () => {
    const jobs = [failed({})]
    expect(
      pick(instance({ deletedAt: at(0), status: "failed" }), jobs),
    ).toEqual([])
    expect(pick(instance({ status: "running" }), jobs)).toEqual([])
  })

  it("offers to run a postponed deletion now, and to retry a failed one", () => {
    const queue = "delete-instance"
    expect(
      pick(deleted, [job({ delayMs: 72 * HOUR, queue, state: "delayed" })]),
    ).toEqual([["job", "promote"]])
    expect(
      pick(instance({ deletedAt: at(5), status: "failed" }), [
        failed({ queue }),
      ]),
    ).toEqual([["job", "retry"]])
    expect(
      pick(instance({ deletedAt: at(5), status: "deleted" }), [
        failed({ queue }),
      ]),
    ).toEqual([])
  })

  it("offers to move up a waiting job only when that changes something", () => {
    const i = instance({ status: "queued" })
    expect(pick(i, [job({ ahead: 3 })])).toEqual([["job", "run-next"]])
    expect(pick(i, [job({ ahead: 1, isFirst: true })])).toEqual([["job", null]])
    expect(pick(i, [job({ ahead: 3, queuePaused: true })])).toEqual([
      ["job", null],
    ])
  })

  it("leaves running jobs and short delays alone", () => {
    expect(
      pick(instance({ status: "provisioning" }), [job({ state: "active" })]),
    ).toEqual([["job", null]])
    expect(
      pick(instance(), [
        job({ delayMs: 500, queue: "firewall-sync", state: "delayed" }),
      ]),
    ).toEqual([["job", null]])
  })

  describe("power actions", () => {
    const reboot = failed({ powerAction: "reboot", queue: "power-action" })

    it("offers a retry while the instance can still take the action", () => {
      expect(pick(instance(), [reboot])).toEqual([["job", "retry"]])
      expect(pick(instance({ status: "stopped" }), [reboot])).toEqual([])
    })

    it("drops a failure that a later request has replaced", () => {
      expect(pick(instance(), [reboot], at(2))).toEqual([["job", "retry"]])
      expect(pick(instance(), [reboot], at(0.5))).toEqual([])
    })

    it("only offers the latest failure", () => {
      const older = failed({
        failedAt: at(3),
        jobId: "older",
        powerAction: "shutdown",
        queue: "power-action",
      })
      expect(pick(instance(), [older, reboot])).toEqual([["job", "retry"]])
    })

    it("hides a failure while another one is queued or running", () => {
      const next = job({
        jobId: "next",
        powerAction: "stop",
        queue: "power-action",
        state: "active",
      })
      expect(pick(instance(), [reboot, next])).toEqual([["next", null]])
    })
  })

  describe("backups", () => {
    const queue = "backup"
    const scheduled = job({
      delayMs: 8 * HOUR,
      jobId: "scheduled",
      queue,
      state: "delayed",
    })

    it("does not treat the nightly schedule as a postponed job", () => {
      expect(pick(instance(), [scheduled])).toEqual([])
    })

    it("still offers a retry next to the schedule", () => {
      expect(
        pick(instance({ backupLastStatus: "failed" }), [
          scheduled,
          failed({ queue }),
        ]),
      ).toEqual([["job", "retry"]])
    })

    it("offers to skip the wait before a second attempt", () => {
      expect(
        pick(instance({ backupLastStatus: "failed" }), [
          job({ attemptsMade: 1, delayMs: 300_000, queue, state: "delayed" }),
        ]),
      ).toEqual([["job", "promote"]])
    })

    it("drops a failure once a backup worked or backups are off", () => {
      const jobs = [failed({ queue })]
      expect(pick(instance({ backupLastStatus: "completed" }), jobs)).toEqual(
        [],
      )
      expect(
        pick(
          instance({ backupEnabled: false, backupLastStatus: "failed" }),
          jobs,
        ),
      ).toEqual([])
    })
  })

  it("offers a firewall retry only while the firewall is out of sync", () => {
    const jobs = [failed({ queue: "firewall-sync" })]
    expect(pick(instance({ firewallSyncStatus: "failed" }), jobs)).toEqual([
      ["job", "retry"],
    ])
    expect(pick(instance(), jobs)).toEqual([])
  })
})
