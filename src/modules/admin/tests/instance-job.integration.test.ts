/**
 * `admin.instance.jobs` and `admin.instance.runJob` against a real Postgres,
 * with the BullMQ queues replaced by in-memory fakes. Skipped unless
 * TEST_DATABASE_URL points at a migrated database. Creates its own rows and
 * deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/admin/tests
 */
import { sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test"

import type * as InstanceRouterModule from "@/modules/admin/api/routers/instance"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

type State = "active" | "delayed" | "failed" | "waiting"

type FakeJob = {
  attemptsMade: number
  data: unknown
  delay: number
  failedReason?: string
  finishedOn?: number
  id: string
  queue: string
  state: State
  timestamp: number
}

const fake = vi.hoisted(() => ({
  /** What was done to which job, in order. */
  calls: [] as string[],
  jobs: [] as FakeJob[],
  /** Make every job change throw, as if Redis were down. */
  queueDown: false,
}))

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    PROXMOX_NODE: "node",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => ({}),
  isProxmoxAlreadyExistsError: () => false,
  isProxmoxNotFoundError: () => false,
  isProxmoxPermissionError: () => false,
}))
vi.mock("@/modules/admin/queues/registry", () => {
  function wrap(job: FakeJob) {
    async function change(call: string, state: State) {
      if (fake.queueDown) throw new Error("Redis is down")
      fake.calls.push(`${call} ${job.id}`)
      job.state = state
    }
    return {
      ...job,
      changePriority: () => change("move", "waiting"),
      promote: () => change("promote", "waiting"),
      retry: () => change("retry", "waiting"),
    }
  }
  function queue(slug: string) {
    const inQueue = () => fake.jobs.filter((job) => job.queue === slug)
    return {
      get: () => ({
        getJob: async (id: string) => {
          const job = inQueue().find((j) => j.id === id)
          return job && wrap(job)
        },
        getJobs: async (states: State[]) =>
          inQueue()
            .filter((job) => states.includes(job.state))
            .map(wrap),
        isPaused: async () => false,
      }),
      label: slug,
    }
  }
  return {
    QUEUES: Object.fromEntries(
      [
        "backup",
        "delete-instance",
        "firewall-sync",
        "power-action",
        "provision",
      ].map((slug) => [slug, queue(slug)]),
    ),
  }
})

type Person = "admin" | "user"

describe.skipIf(!TEST_DATABASE_URL)("instance jobs against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const org = `job-org-${run}`
  const userId = (person: Person) => `job-${person}-${run}`
  const web = randomUUID()
  const other = randomUUID()
  const vmid = 1_000_000 + Math.floor(Math.random() * 90000) * 4

  let db: (typeof DbModule)["db"]
  let router: (typeof InstanceRouterModule)["adminInstanceRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]

  function caller(person: Person) {
    const id = userId(person)
    return createCallerFactory(router)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: null, userId: id },
        user: {
          email: `${id}@example.test`,
          id,
          image: null,
          name: id,
          role: person,
        },
      },
    } as never)
  }

  function addJob(overrides: Partial<FakeJob> & Pick<FakeJob, "queue">) {
    const job: FakeJob = {
      attemptsMade: 0,
      data: { instanceId: web },
      delay: 0,
      id: `job-${fake.jobs.length + 1}`,
      state: "waiting",
      timestamp: Date.now() - 60_000,
      ...overrides,
    }
    if (job.state === "failed") {
      job.attemptsMade = 3
      job.failedReason ??= "boom"
      job.finishedOn ??= Date.now() - 30_000
    }
    fake.jobs.push(job)
    return job.id
  }

  async function setInstance(
    status: string,
    options: { deleted?: boolean; firewall?: string } = {},
  ) {
    await db.execute(sql`
      update instance set status = ${status},
        deleted_at = ${options.deleted ? sql`now()` : null},
        firewall_sync_status = ${options.firewall ?? "synced"}
      where id = ${web}`)
  }

  async function getInstance() {
    const row = await db.query.instanceTable.findFirst({
      columns: { firewallSyncStatus: true, status: true },
      where: (i, { eq }) => eq(i.id, web),
    })
    if (!row) throw new Error("Test instance is gone")
    return row
  }

  async function activityTypes() {
    const rows = await db.query.activityTable.findMany({
      columns: { actorId: true, organizationId: true, type: true },
      where: (a, { eq }) => eq(a.referenceId, web),
    })
    return rows
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ adminInstanceRouter: router } =
      await import("@/modules/admin/api/routers/instance"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${org}, 'Org', ${org})`,
    )
    for (const person of ["admin", "user"] as const) {
      const id = userId(person)
      await db.execute(
        sql`insert into "user" (id, name, email, role) values (${id}, ${id}, ${`${id}@example.test`}, ${person})`,
      )
    }
    await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${`net-${run}`}, ${`net-${run}`}, '10.0.3.0', '10.0.3.1', 4005, '{1.1.1.1}')`)
    await db.execute(sql`insert into operating_system_category (id, name, slug)
      values (${`cat-${run}`}, ${`Linux ${run}`}, ${`linux-${run}`})`)
    await db.execute(sql`insert into operating_system_family (id, category_id, name, slug)
      values (${`fam-${run}`}, ${`cat-${run}`}, 'Ubuntu', ${`ubuntu-${run}`})`)
    await db.execute(sql`insert into operating_system_release (id, family_id, version)
      values (${`rel-${run}`}, ${`fam-${run}`}, '24.04')`)
    await db.execute(sql`insert into operating_system (id, name, slug, pve_vmid, release_id, status)
      values (${`os-${run}`}, ${`os-${run}`}, ${`os-${run}`}, ${900000 + Math.floor(Math.random() * 90000)}, ${`rel-${run}`}, 'active')`)
    await db.execute(sql`insert into resource_plan (id, name, slug, description, cores, memory, disk, status)
      values (${`plan-${run}`}, ${`plan-${run}`}, ${`plan-${run}`}, 'd', 1, 512, 10, 'active')`)
    for (const [index, id] of [web, other].entries()) {
      await db.execute(sql`
        insert into instance (id, hostname, organization_id, network_id, operating_system_id,
          resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status)
        values (${id}, ${`vm-${index}-${run}`}, ${org}, ${`net-${run}`}, ${`os-${run}`},
          ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid + index}, 'running')`)
    }
  })

  beforeEach(async () => {
    fake.calls = []
    fake.jobs = []
    fake.queueDown = false
    await setInstance("running")
    await db.execute(sql`delete from activity where organization_id = ${org}`)
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(sql`delete from activity where organization_id = ${org}`)
    await db.execute(sql`delete from organization where id = ${org}`)
    await db.execute(
      sql`delete from "user" where email like ${`%-${run}@example.test`}`,
    )
    await db.execute(sql`delete from network where id = ${`net-${run}`}`)
    await db.execute(
      sql`delete from operating_system where id = ${`os-${run}`}`,
    )
    await db.execute(
      sql`delete from operating_system_release where id = ${`rel-${run}`}`,
    )
    await db.execute(
      sql`delete from operating_system_family where id = ${`fam-${run}`}`,
    )
    await db.execute(
      sql`delete from operating_system_category where id = ${`cat-${run}`}`,
    )
    await db.execute(sql`delete from resource_plan where id = ${`plan-${run}`}`)
  })

  it("is only for platform admins", async () => {
    await setInstance("failed")
    const jobId = addJob({ queue: "provision", state: "failed" })
    const input = {
      action: "retry",
      id: web,
      jobId,
      queue: "provision",
    } as const

    await expect(caller("user").jobs({})).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    await expect(caller("user").runJob(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    expect(fake.calls).toEqual([])
    expect((await getInstance()).status).toBe("failed")
  })

  it("lists each job with its instance", async () => {
    await setInstance("failed")
    addJob({ queue: "provision", state: "failed" })
    addJob({ data: { instanceId: other }, queue: "backup", state: "active" })
    addJob({ data: { instanceId: randomUUID() }, queue: "backup" })
    addJob({ data: "garbage", queue: "backup" })

    const all = await caller("admin").jobs({})
    expect(all).toHaveLength(2)
    expect(all).toContainEqual(
      expect.objectContaining({
        action: "retry",
        instanceId: web,
        queue: "provision",
      }),
    )
    expect(all).toContainEqual(
      expect.objectContaining({
        action: null,
        instanceId: other,
        queue: "backup",
      }),
    )
    expect(await caller("admin").jobs({ id: web })).toHaveLength(1)
  })

  it("retries failed provisioning and logs it on the instance", async () => {
    await setInstance("failed")
    const jobId = addJob({ queue: "provision", state: "failed" })

    await caller("admin").runJob({
      action: "retry",
      id: web,
      jobId,
      queue: "provision",
    })

    expect(fake.calls).toEqual([`retry ${jobId}`])
    expect((await getInstance()).status).toBe("queued")
    expect(await activityTypes()).toEqual([
      {
        actorId: userId("admin"),
        organizationId: org,
        type: "queue_job_retried",
      },
    ])
  })

  it("runs a postponed deletion now", async () => {
    await setInstance("pending_deletion", { deleted: true })
    const jobId = addJob({
      delay: 3 * 24 * 60 * 60 * 1000,
      queue: "delete-instance",
      state: "delayed",
    })

    await caller("admin").runJob({
      action: "promote",
      id: web,
      jobId,
      queue: "delete-instance",
    })

    expect(fake.calls).toEqual([`promote ${jobId}`])
    expect((await getInstance()).status).toBe("deleting")
    expect((await activityTypes())[0]?.type).toBe("queue_job_promoted")
  })

  it("moves a waiting job up without touching the instance", async () => {
    await setInstance("queued")
    addJob({ data: { instanceId: other }, queue: "provision" })
    const jobId = addJob({ queue: "provision" })

    await caller("admin").runJob({
      action: "run-next",
      id: web,
      jobId,
      queue: "provision",
    })

    expect(fake.calls).toEqual([`move ${jobId}`])
    expect((await getInstance()).status).toBe("queued")
    expect((await activityTypes())[0]?.type).toBe("queue_job_prioritized")
  })

  it("moves the status along for power actions and firewall syncs", async () => {
    const rebootId = addJob({
      data: { action: "reboot", instanceId: web },
      queue: "power-action",
      state: "failed",
    })
    await caller("admin").runJob({
      action: "retry",
      id: web,
      jobId: rebootId,
      queue: "power-action",
    })
    expect((await getInstance()).status).toBe("restarting")

    await setInstance("running", { firewall: "failed" })
    const syncId = addJob({ queue: "firewall-sync", state: "failed" })
    await caller("admin").runJob({
      action: "retry",
      id: web,
      jobId: syncId,
      queue: "firewall-sync",
    })
    expect(await getInstance()).toEqual({
      firewallSyncStatus: "pending",
      status: "running",
    })
  })

  it("drops a failed power action after a newer request", async () => {
    addJob({
      data: { action: "reboot", instanceId: web },
      queue: "power-action",
      state: "failed",
    })
    expect(await caller("admin").jobs({ id: web })).toHaveLength(1)

    await db.execute(sql`
      insert into activity (id, type, actor_type, channel, organization_id, reference_id, reference_type, metadata)
      values (${randomUUID()}, 'instance_power_action_requested', 'system', 'worker', ${org}, ${web}, 'instance', '{}')`)
    expect(await caller("admin").jobs({ id: web })).toEqual([])
  })

  it("refuses jobs the instance has moved past", async () => {
    const jobId = addJob({ queue: "provision", state: "failed" })
    const retry = {
      action: "retry",
      id: web,
      jobId,
      queue: "provision",
    } as const

    // Deleted since it failed: provisioning again would bring the VM back.
    await setInstance("failed", { deleted: true })
    await expect(caller("admin").runJob(retry)).rejects.toMatchObject({
      code: "CONFLICT",
    })

    // Another action than the one the job is open to.
    await setInstance("failed")
    await expect(
      caller("admin").runJob({ ...retry, action: "promote" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })

    // Someone else's job.
    await expect(
      caller("admin").runJob({ ...retry, id: other }),
    ).rejects.toMatchObject({ code: "CONFLICT" })

    expect(fake.calls).toEqual([])
    expect(await activityTypes()).toEqual([])
  })

  it("lets only one of two simultaneous retries through", async () => {
    await setInstance("failed")
    const jobId = addJob({ queue: "provision", state: "failed" })
    const retry = {
      action: "retry",
      id: web,
      jobId,
      queue: "provision",
    } as const

    const results = await Promise.allSettled([
      caller("admin").runJob(retry),
      caller("admin").runJob(retry),
    ])

    expect(results.map((r) => r.status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(fake.calls).toEqual([`retry ${jobId}`])
  })

  it("puts the instance back when the queue can't be reached", async () => {
    await setInstance("failed")
    const jobId = addJob({ queue: "provision", state: "failed" })
    fake.queueDown = true

    await expect(
      caller("admin").runJob({
        action: "retry",
        id: web,
        jobId,
        queue: "provision",
      }),
    ).rejects.toThrow("Redis is down")

    expect((await getInstance()).status).toBe("failed")
    expect(await activityTypes()).toEqual([])
  })
})
