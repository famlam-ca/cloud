/**
 * `instance.sshStatus` against a real Postgres, with Proxmox and the connection
 * to the instance replaced by fakes. Skipped unless TEST_DATABASE_URL points at
 * a migrated database. Creates its own organizations, users and instances and
 * deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/instances/tests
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

import type * as InstanceRouterModule from "@/modules/instances/api/routers/instance"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => ({
  answering: true,
  probed: [] as string[],
  /** `null`: Proxmox cannot be reached. */
  vm: null as { status: string; uptime?: number } | null,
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
  getProxmoxClient: () => ({
    nodes: {
      $: () => ({
        qemu: {
          $: () => ({
            status: {
              current: {
                $get: async () => {
                  if (!fake.vm) throw new Error("connect ETIMEDOUT")
                  return fake.vm
                },
              },
            },
          }),
        },
      }),
    },
  }),
}))
vi.mock("@/modules/instances/services/ssh-probe", () => ({
  isSshAnswering: async (host: string) => {
    fake.probed.push(host)
    return fake.answering
  },
}))
vi.mock("@/modules/platform-settings/services/platform-setting", () => ({}))
vi.mock("@/modules/instances/queues/backup-queue", () => ({}))
vi.mock("@/modules/instances/queues/delete-instance-queue", () => ({}))
vi.mock("@/modules/instances/queues/firewall-sync-queue", () => ({}))
vi.mock("@/modules/instances/queues/power-action-queue", () => ({}))
vi.mock("@/modules/instances/queues/provision-queue", () => ({}))
vi.mock("@/modules/instances/services/firewall", () => ({}))
vi.mock("@/modules/networking/services/network", () => ({}))
vi.mock("@/modules/networking/queries/network", () => ({}))

type Person = "instanceOwner" | "member" | "outsider" | "owner"

describe.skipIf(!TEST_DATABASE_URL)(
  "instance SSH status against Postgres",
  () => {
    const run = randomUUID().slice(0, 8)
    const orgA = `ssh-org-a-${run}`
    const orgB = `ssh-org-b-${run}`
    const userId = (person: Person) => `ssh-${person}-${run}`
    const memberId = (person: Person) => `m-${userId(person)}`
    const instanceA = `ssh-inst-a-${run}`
    const instanceB = `ssh-inst-b-${run}`
    const base = 600000 + Math.floor(Math.random() * 90000) * 2
    const vmidA = base
    const vmidB = base + 1
    const octet = () => Math.floor(Math.random() * 250) + 1
    const subnet = `10.${octet()}.${octet()}`
    const addresses = { primary: `${subnet}.20`, secondary: `${subnet}.10` }

    let db: (typeof DbModule)["db"]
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

    async function setStatus(status: string) {
      await db.execute(
        sql`update instance set status = ${status} where id = ${instanceA}`,
      )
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

    beforeAll(async () => {
      ;({ db } = await import("@/server/db"))
      ;({ instanceRouter } =
        await import("@/modules/instances/api/routers/instance"))
      ;({ createCallerFactory } = await import("@/server/api/init"))

      await db.execute(
        sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
      )
      await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${`net-${run}`}, 'n', ${`${subnet}.0`}, '10.0.0.1', ${octet() * 1000 + octet()}, '{1.1.1.1}')`)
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
      // Not the first address on purpose: the primary one is what counts.
      await db.execute(sql`
      insert into ip_allocation (id, gateway, instance_id, ip_address, is_primary, network_id)
      values
        (${`ip-a-${run}`}, '10.0.0.1', ${instanceA}, ${addresses.secondary}, false, ${`net-${run}`}),
        (${`ip-b-${run}`}, '10.0.0.1', ${instanceA}, ${addresses.primary}, true, ${`net-${run}`})`)

      await db.execute(
        sql`insert into access_binding (id, member_id, instance_id, role) values (${randomUUID()}, ${memberId("instanceOwner")}, ${instanceA}, 'instance-owner')`,
      )
    })

    beforeEach(async () => {
      fake.answering = true
      fake.probed = []
      fake.vm = { status: "running", uptime: 30 }
      await setStatus("running")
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
      await db.execute(
        sql`delete from ip_allocation where network_id = ${`net-${run}`}`,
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
      await db.execute(
        sql`delete from resource_plan where id = ${`plan-${run}`}`,
      )
    })

    const status = (person: Person, id = instanceA) =>
      instances(person).sshStatus({ id })

    it("is ready when SSH answers on the primary address", async () => {
      expect(await status("owner")).toEqual({ bootedAt: null, status: "ready" })
      expect(fake.probed).toEqual([addresses.primary])
    })

    it("is starting while a recently booted instance does not answer", async () => {
      fake.answering = false
      const result = await status("owner")
      expect(result.status).toBe("starting")
      const age = Date.now() - (result.bootedAt?.getTime() ?? 0)
      expect(age).toBeGreaterThanOrEqual(30_000)
      expect(age).toBeLessThan(40_000)
    })

    it("is unresponsive when it has been up for long without answering", async () => {
      fake.answering = false
      fake.vm = { status: "running", uptime: 3600 }
      expect((await status("owner")).status).toBe("unresponsive")
    })

    it("is unresponsive when Proxmox cannot say how long it has been up", async () => {
      fake.answering = false
      fake.vm = null
      expect(await status("owner")).toEqual({
        bootedAt: null,
        status: "unresponsive",
      })
    })

    it("is offline when it was shut down from the inside", async () => {
      fake.answering = false
      fake.vm = { status: "stopped", uptime: 0 }
      expect((await status("owner")).status).toBe("offline")
    })

    it("does not connect to an instance that is not running", async () => {
      await setStatus("provisioning")
      expect((await status("owner")).status).toBe("offline")
      expect(fake.probed).toEqual([])
    })

    it("works through an instance-scoped binding", async () => {
      expect((await status("instanceOwner")).status).toBe("ready")
    })

    it("honours a deny override", async () => {
      const undo = await denyOverride("instanceOwner", "instance:read")
      try {
        await rejects(status("instanceOwner"), "NOT_FOUND")
        expect(fake.probed).toEqual([])
      } finally {
        await undo()
      }
    })

    it("hides other organizations' instances without connecting to them", async () => {
      await rejects(status("outsider"), "NOT_FOUND")
      await rejects(status("owner", instanceB), "NOT_FOUND")
      expect(fake.probed).toEqual([])
    })
  },
)
