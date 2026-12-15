import { sql } from "drizzle-orm"
/**
 * The instance backup procedures (`instanceBackup.*` and
 * `instance.setBackupEnabled`) against a real Postgres, with Proxmox and the
 * backup queue replaced by in-memory fakes. Skipped unless TEST_DATABASE_URL
 * points at a migrated database. Creates its own organizations, users and
 * instances and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/instances/tests
 */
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

import type * as BackupRouterModule from "@/modules/instances/api/routers/backup"
import type * as InstanceRouterModule from "@/modules/instances/api/routers/instance"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => {
  interface Archive {
    ctime: number
    format: string
    notes?: string
    protected?: boolean
    size: number
    vmid: number
    volid: string
  }
  return {
    archives: [] as Archive[],
    deleted: [] as string[],
    pending: new Map<string, "queued" | "running">(),
    queued: [] as string[],
    settings: { "backups.keepLast": 3, "backups.memberToggleEnabled": true },
    storage: "backup-store" as string | undefined,
  }
})

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    get PROXMOX_BACKUP_STORAGE() {
      return fake.storage
    },
    PROXMOX_NODE: "node",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => ({
    nodes: {
      $: () => ({
        storage: {
          $: () => ({
            content: {
              $: (volid: string) => ({
                $delete: async () => {
                  fake.deleted.push(volid)
                  fake.archives = fake.archives.filter((a) => a.volid !== volid)
                  return null
                },
              }),
              $get: async ({ vmid }: { vmid: number }) =>
                fake.archives.filter((a) => a.vmid === vmid),
            },
          }),
        },
      }),
    },
  }),
}))
vi.mock("@/modules/instances/queues/backup-queue", () => ({
  addBackupNowJob: async ({ instanceId }: { instanceId: string }) => {
    fake.queued.push(instanceId)
    fake.pending.set(instanceId, "queued")
    return { jobId: `job-${fake.queued.length}` }
  },
  backupSchedulerId: (id: string) => `backup:${id}`,
  getBackupQueue: () => ({}),
  getNextScheduledBackupAt: async () => new Date("2030-01-01T10:00:00Z"),
  getPendingBackupState: async (instanceId: string) =>
    fake.pending.get(instanceId) ?? null,
  removeBackupScheduler: async () => {},
  upsertBackupScheduler: async () => {},
}))
vi.mock("@/modules/platform-settings/services/platform-setting", () => ({
  getPlatformSetting: async (key: keyof typeof fake.settings) =>
    fake.settings[key],
}))
vi.mock("@/modules/instances/queues/delete-instance-queue", () => ({}))
vi.mock("@/modules/instances/queues/power-action-queue", () => ({}))
vi.mock("@/modules/instances/queues/provision-queue", () => ({}))
vi.mock("@/modules/instances/services/firewall", () => ({}))
vi.mock("@/modules/networking/services/network", () => ({}))
vi.mock("@/modules/networking/queries/network", () => ({}))

type Person = "instanceOwner" | "member" | "outsider" | "owner"

describe.skipIf(!TEST_DATABASE_URL)("instance backups against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `bk-org-a-${run}`
  const orgB = `bk-org-b-${run}`
  const userId = (person: Person) => `bk-${person}-${run}`
  const memberId = (person: Person) => `m-${userId(person)}`
  const instanceA = `bk-inst-a-${run}`
  const instanceB = `bk-inst-b-${run}`
  const base = 600000 + Math.floor(Math.random() * 90000) * 2
  const vmidA = base
  const vmidB = base + 1

  let db: (typeof DbModule)["db"]
  let instanceBackupRouter: (typeof BackupRouterModule)["instanceBackupRouter"]
  let instanceRouter: (typeof InstanceRouterModule)["instanceRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]

  function context(person: Person) {
    const id = userId(person)
    const organizationId = person === "outsider" ? orgB : orgA
    return {
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: organizationId, userId: id },
        user: { email: `${id}@example.test`, id, image: null, name: id },
      },
    } as never
  }

  const backups = (person: Person) =>
    createCallerFactory(instanceBackupRouter)(context(person))
  const instances = (person: Person) =>
    createCallerFactory(instanceRouter)(context(person))

  async function rejects(promise: Promise<unknown>, code: string) {
    await expect(promise).rejects.toMatchObject({ code })
  }

  async function makePerson(
    person: Person,
    organizationId: string,
    role: string,
  ) {
    const id = userId(person)
    await db.execute(
      sql`insert into "user" (id, name, email) values (${id}, ${id}, ${`${id}@example.test`})`,
    )
    await db.execute(
      sql`insert into member (id, organization_id, user_id, role) values (${memberId(person)}, ${organizationId}, ${id}, ${role})`,
    )
  }

  async function makeInstance(
    id: string,
    organizationId: string,
    vmid: number,
  ) {
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status, backup_enabled)
      values (${id}, ${id}, ${organizationId}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid}, 'running', true)`)
  }

  async function denyOverride(person: Person, permission: string) {
    const id = randomUUID()
    await db.execute(
      sql`insert into access_override (id, member_id, permission, effect) values (${id}, ${memberId(person)}, ${permission}, 'deny')`,
    )
    return async () => {
      await db.execute(sql`delete from access_override where id = ${id}`)
    }
  }

  const now = () => Math.floor(Date.now() / 1000)

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ instanceBackupRouter } =
      await import("@/modules/instances/api/routers/backup"))
    ;({ instanceRouter } =
      await import("@/modules/instances/api/routers/instance"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
    )
    await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${`net-${run}`}, 'n', '10.0.0.0', '10.0.0.1', 1, '{1.1.1.1}')`)
    await db.execute(sql`insert into operating_system_category (id, name, slug)
      values (${`cat-${run}`}, ${`Linux ${run}`}, ${`linux-${run}`})`)
    await db.execute(sql`insert into operating_system_family (id, category_id, name, slug)
      values (${`fam-${run}`}, ${`cat-${run}`}, 'Ubuntu', ${`ubuntu-${run}`})`)
    await db.execute(sql`insert into operating_system_release (id, family_id, version)
      values (${`rel-${run}`}, ${`fam-${run}`}, '24.04')`)
    await db.execute(sql`insert into operating_system (id, name, slug, pve_vmid, release_id, status)
      values (${`os-${run}`}, 'os', ${`os-${run}`}, ${900000 + Math.floor(Math.random() * 90000)}, ${`rel-${run}`}, 'active')`)
    await db.execute(sql`insert into resource_plan (id, name, slug, description, cores, memory, disk, status)
      values (${`plan-${run}`}, 'p', ${`plan-${run}`}, 'd', 1, 512, 10, 'active')`)

    await makePerson("owner", orgA, "owner")
    await makePerson("member", orgA, "member")
    await makePerson("instanceOwner", orgA, "member")
    await makePerson("outsider", orgB, "owner")

    await makeInstance(instanceA, orgA, vmidA)
    await makeInstance(instanceB, orgB, vmidB)

    await db.execute(
      sql`insert into access_binding (id, member_id, instance_id, role) values (${randomUUID()}, ${memberId("instanceOwner")}, ${instanceA}, 'instance-owner')`,
    )
  })

  beforeEach(async () => {
    fake.archives = [
      // From a previous instance that had the same vmid: must stay hidden.
      {
        ctime: now() - 365 * 24 * 3600,
        format: "vma.zst",
        size: 1,
        vmid: vmidA,
        volid: `backup-store:backup/vzdump-qemu-${vmidA}-old.vma.zst`,
      },
      {
        ctime: now() + 60,
        format: "vma.zst",
        size: 1000,
        vmid: vmidA,
        volid: `backup-store:backup/vzdump-qemu-${vmidA}-a1.vma.zst`,
      },
      {
        ctime: now() + 120,
        format: "vma.zst",
        protected: true,
        size: 2000,
        vmid: vmidA,
        volid: `backup-store:backup/vzdump-qemu-${vmidA}-a2.vma.zst`,
      },
      {
        ctime: now() + 60,
        format: "vma.zst",
        size: 3000,
        vmid: vmidB,
        volid: `backup-store:backup/vzdump-qemu-${vmidB}-b1.vma.zst`,
      },
    ]
    fake.deleted = []
    fake.pending.clear()
    fake.queued = []
    fake.settings["backups.memberToggleEnabled"] = true
    fake.storage = "backup-store"
    await db.execute(
      sql`update instance set backup_enabled = true, status = 'running' where id in (${instanceA}, ${instanceB})`,
    )
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(
      sql`delete from activity where organization_id in (${orgA}, ${orgB})`,
    )
    await db.execute(
      sql`delete from organization where id in (${orgA}, ${orgB})`,
    )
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

  describe("list", () => {
    it("lists the instance's own archives newest first, hiding older vmid owners", async () => {
      const { items } = await backups("owner").list({ instanceId: instanceA })
      expect(items.map((b) => b.volid)).toEqual([
        `backup-store:backup/vzdump-qemu-${vmidA}-a2.vma.zst`,
        `backup-store:backup/vzdump-qemu-${vmidA}-a1.vma.zst`,
      ])
      expect(items[0]).toMatchObject({ protected: true, size: 2000 })
    })

    it("works through an instance-scoped binding", async () => {
      const { items } = await backups("instanceOwner").list({
        instanceId: instanceA,
      })
      expect(items).toHaveLength(2)
    })

    it("forbids members who can only read the instance", async () => {
      await rejects(
        backups("member").list({ instanceId: instanceA }),
        "FORBIDDEN",
      )
    })

    it("honours a deny override", async () => {
      const undo = await denyOverride("instanceOwner", "instance:backup")
      try {
        await rejects(
          backups("instanceOwner").list({ instanceId: instanceA }),
          "FORBIDDEN",
        )
      } finally {
        await undo()
      }
    })

    it("hides other organizations' instances", async () => {
      await rejects(
        backups("outsider").list({ instanceId: instanceA }),
        "NOT_FOUND",
      )
      await rejects(
        backups("owner").list({ instanceId: instanceB }),
        "NOT_FOUND",
      )
    })

    it("returns nothing when no backup storage is configured", async () => {
      fake.storage = undefined
      const { items } = await backups("owner").list({ instanceId: instanceA })
      expect(items).toEqual([])
    })
  })

  describe("overview", () => {
    it("reports schedule, retention and pending state", async () => {
      fake.pending.set(instanceA, "running")
      const overview = await backups("instanceOwner").overview({
        instanceId: instanceA,
      })
      expect(overview).toMatchObject({
        canEnable: true,
        configured: true,
        enabled: true,
        keepLast: 3,
        nextRunAt: new Date("2030-01-01T10:00:00Z"),
        pending: "running",
      })
    })

    it("has no next run while backups are off", async () => {
      await db.execute(
        sql`update instance set backup_enabled = false where id = ${instanceA}`,
      )
      const overview = await backups("owner").overview({
        instanceId: instanceA,
      })
      expect(overview).toMatchObject({ enabled: false, nextRunAt: null })
    })

    it("is forbidden without instance:backup", async () => {
      await rejects(
        backups("member").overview({ instanceId: instanceA }),
        "FORBIDDEN",
      )
    })
  })

  describe("create", () => {
    it("queues a backup and logs it", async () => {
      const { jobId } = await backups("instanceOwner").create({
        instanceId: instanceA,
      })
      expect(jobId).toBeTruthy()
      expect(fake.queued).toEqual([instanceA])

      const rows = await db.execute(
        sql`select actor_id from activity where reference_id = ${instanceA} and type = 'instance_backup_requested'`,
      )
      expect(rows.map((r) => r.actor_id)).toContain(userId("instanceOwner"))
    })

    it("refuses a second backup while one is pending", async () => {
      await backups("owner").create({ instanceId: instanceA })
      await rejects(
        backups("owner").create({ instanceId: instanceA }),
        "CONFLICT",
      )
      expect(fake.queued).toHaveLength(1)
    })

    it("needs backups turned on and a running or stopped instance", async () => {
      await db.execute(
        sql`update instance set backup_enabled = false where id = ${instanceA}`,
      )
      await rejects(
        backups("owner").create({ instanceId: instanceA }),
        "PRECONDITION_FAILED",
      )

      await db.execute(
        sql`update instance set backup_enabled = true, status = 'provisioning' where id = ${instanceA}`,
      )
      await rejects(
        backups("owner").create({ instanceId: instanceA }),
        "PRECONDITION_FAILED",
      )
      expect(fake.queued).toEqual([])
    })

    it("is forbidden without instance:backup and isolated per org", async () => {
      await rejects(
        backups("member").create({ instanceId: instanceA }),
        "FORBIDDEN",
      )
      await rejects(
        backups("outsider").create({ instanceId: instanceA }),
        "NOT_FOUND",
      )
      expect(fake.queued).toEqual([])
    })
  })

  describe("delete", () => {
    const a1 = () => `backup-store:backup/vzdump-qemu-${vmidA}-a1.vma.zst`

    it("deletes one of the instance's archives and logs it", async () => {
      const result = await backups("instanceOwner").delete({
        instanceId: instanceA,
        volid: a1(),
      })
      expect(result).toEqual({ volid: a1() })
      expect(fake.deleted).toEqual([a1()])

      const rows = await db.execute(
        sql`select metadata from activity where reference_id = ${instanceA} and type = 'instance_backup_deleted'`,
      )
      expect(rows.at(-1)?.metadata).toMatchObject({ volid: a1() })
    })

    it("refuses protected archives", async () => {
      await rejects(
        backups("owner").delete({
          instanceId: instanceA,
          volid: `backup-store:backup/vzdump-qemu-${vmidA}-a2.vma.zst`,
        }),
        "PRECONDITION_FAILED",
      )
      expect(fake.deleted).toEqual([])
    })

    it("never deletes archives of another instance or a previous vmid owner", async () => {
      await rejects(
        backups("owner").delete({
          instanceId: instanceA,
          volid: `backup-store:backup/vzdump-qemu-${vmidB}-b1.vma.zst`,
        }),
        "NOT_FOUND",
      )
      await rejects(
        backups("owner").delete({
          instanceId: instanceA,
          volid: `backup-store:backup/vzdump-qemu-${vmidA}-old.vma.zst`,
        }),
        "NOT_FOUND",
      )
      expect(fake.deleted).toEqual([])
    })

    it("is forbidden without instance:backup, with a deny override, and across orgs", async () => {
      await rejects(
        backups("member").delete({ instanceId: instanceA, volid: a1() }),
        "FORBIDDEN",
      )

      const undo = await denyOverride("instanceOwner", "instance:backup")
      try {
        await rejects(
          backups("instanceOwner").delete({
            instanceId: instanceA,
            volid: a1(),
          }),
          "FORBIDDEN",
        )
      } finally {
        await undo()
      }

      await rejects(
        backups("outsider").delete({ instanceId: instanceA, volid: a1() }),
        "NOT_FOUND",
      )
      expect(fake.deleted).toEqual([])
    })
  })

  describe("setBackupEnabled", () => {
    it("is checked against instance:backup", async () => {
      await db.execute(
        sql`update instance set backup_enabled = false where id = ${instanceA}`,
      )
      await rejects(
        instances("member").setBackupEnabled({ enabled: true, id: instanceA }),
        "FORBIDDEN",
      )

      const undo = await denyOverride("instanceOwner", "instance:backup")
      try {
        await rejects(
          instances("instanceOwner").setBackupEnabled({
            enabled: true,
            id: instanceA,
          }),
          "FORBIDDEN",
        )
      } finally {
        await undo()
      }

      const result = await instances("instanceOwner").setBackupEnabled({
        enabled: true,
        id: instanceA,
      })
      expect(result).toEqual({ backupEnabled: true, id: instanceA })
    })

    it("respects the platform switch for turning backups on, but not off", async () => {
      fake.settings["backups.memberToggleEnabled"] = false
      await instances("owner").setBackupEnabled({
        enabled: false,
        id: instanceA,
      })
      await rejects(
        instances("owner").setBackupEnabled({ enabled: true, id: instanceA }),
        "PRECONDITION_FAILED",
      )
    })
  })
})
