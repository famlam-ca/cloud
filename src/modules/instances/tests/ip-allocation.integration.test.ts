import { eq, sql } from "drizzle-orm"
/**
 * Handing out and releasing IP addresses, and the firewall sets that hold them,
 * against a real Postgres: the create procedure and the delete worker, with
 * Kea, Proxmox and the queues replaced by in-memory fakes. Skipped unless TEST_DATABASE_URL points at a migrated
 * database. Creates its own rows and deletes them again.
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

import type * as InstanceRouterModule from "@/modules/instances/api/routers/instance"
import type * as DeleteInstanceQueueModule from "@/modules/instances/queues/delete-instance-queue"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"
import type * as SchemaModule from "@/server/db/schema"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

type Processor = (job: { data: unknown }) => Promise<unknown>

const fake = vi.hoisted(() => ({
  destroyed: [] as number[],
  /** Allocations a queued deletion without a row still has to release. */
  heldAllocations: new Set<string>(),
  /** Every change to a set, in order. */
  ipsetCalls: [] as string[],
  /** Proxmox address sets, by name; a VM's are prefixed with its VMID. */
  ipsets: new Map<string, string[]>(),
  outsidePool: new Set<number>(),
  processor: null as Processor | null,
  reservations: new Map<string, string>(),
  vmidStart: 1_100_000 + Math.floor(Math.random() * 90000) * 10,
  vms: new Set<number>(),
}))

vi.mock("@/env", () => ({
  env: {
    CLOUD_NETWORK_CIDR: "192.168.80.0/24",
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [
      fake.vmidStart,
      fake.vmidStart + 9,
    ],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    OPNSENSE_CLOUD_NETWORK_VLAN_ID: "80",
    OPNSENSE_SUBNET_UUID: "subnet",
    PLATFORM_ADMIN_CIDR: "192.0.2.0/24",
    PROXMOX_NODE: "node",
  },
}))
vi.mock("bullmq", () => ({
  createNodeRedisClient: () => ({}),
  Queue: class {},
  Worker: class {
    constructor(_name: string, processor: Processor) {
      fake.processor = processor
    }
    on() {}
    async run() {}
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/lib/opnsense", () => ({
  opnsenseClient: {
    get: async (path: string) => {
      if (path === "/kea/dhcpv4/search_subnet") {
        const pools = "192.168.80.50 - 192.168.80.59"
        return { data: { rows: [{ pools, uuid: "subnet" }] } }
      }
      if (path === "/kea/dhcpv4/search_reservation") {
        const rows = [...fake.reservations.keys()].map((ip) => ({
          "%subnet": "192.168.80.0/24",
          ip_address: ip,
          uuid: ip,
        }))
        return { data: { rows } }
      }
      return { data: { rows: [] } }
    },
    post: async (
      path: string,
      body?: { reservation: { hw_address: string; ip_address: string } },
    ) => {
      if (body) {
        const { hw_address, ip_address } = body.reservation
        if (fake.reservations.has(ip_address)) {
          return { data: { result: "failed" } }
        }
        fake.reservations.set(ip_address, hw_address)
        return { data: { result: "saved" } }
      }
      if (path.startsWith("/kea/dhcpv4/del_reservation/")) {
        fake.reservations.delete(path.split("/").at(-1)!)
        return { data: { result: "deleted" } }
      }
      return { data: { status: "ok" } }
    },
  },
}))
// The token only sees VMs in its pool: every other VMID, free or taken, is 403.
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => {
    function assertVisible(vmid: number) {
      if (fake.vms.has(vmid)) return
      throw new Error(
        `GET /nodes/node/qemu/${vmid} failed with 403: Permission check failed (/vms/${vmid}, VM.Audit)`,
      )
    }
    // Like Proxmox, cuts an address with a prefix length down to its network.
    function toNetwork(cidr: string) {
      return cidr.replace(/\.\d+\/24$/, ".0/24")
    }
    function ipsets(prefix = "") {
      return {
        $: (name: string) => {
          const key = prefix + name
          function entries() {
            const set = fake.ipsets.get(key)
            if (!set) throw new Error(`no such IPSet '${name}'`)
            return set
          }
          return {
            $: (cidr: string) => ({
              $delete: async () => {
                fake.ipsetCalls.push(`${key}: remove ${cidr}`)
                fake.ipsets.set(
                  key,
                  entries().filter((c) => c !== cidr),
                )
              },
            }),
            $get: async () => entries().map((cidr) => ({ cidr })),
            $post: async ({ cidr }: { cidr: string }) => {
              fake.ipsetCalls.push(`${key}: add ${cidr}`)
              entries().push(toNetwork(cidr))
            },
          }
        },
        $post: async ({ name }: { name: string }) => {
          fake.ipsets.set(prefix + name, [])
        },
      }
    }
    return {
      cluster: {
        firewall: { ipset: ipsets() },
        nextid: {
          $get: async ({ vmid }: { vmid: number }) => {
            if (fake.vms.has(vmid) || fake.outsidePool.has(vmid)) {
              throw new Error(
                `GET /cluster/nextid failed with 400: Parameter verification failed. (vmid: guest ID ${vmid} is already in use)`,
              )
            }
            return vmid
          },
        },
        resources: {
          $get: async () => [...fake.vms].map((vmid) => ({ vmid })),
        },
      },
      nodes: {
        $: () => ({
          qemu: {
            $: (vmid: number) => ({
              $delete: async () => {
                assertVisible(vmid)
                fake.vms.delete(vmid)
                fake.destroyed.push(vmid)
                return "UPID:destroy"
              },
              firewall: {
                ipset: ipsets(`${vmid}/`),
                options: { $put: async () => null },
                rules: { $get: async () => [], $post: async () => null },
              },
              status: {
                current: {
                  $get: async () => {
                    assertVisible(vmid)
                    return { status: "stopped", vmid }
                  },
                },
              },
            }),
          },
          tasks: {
            $: () => ({
              status: {
                $get: async () => ({ exitstatus: "OK", status: "stopped" }),
              },
            }),
          },
        }),
      },
    }
  },
  isProxmoxAlreadyExistsError: () => false,
  isProxmoxNotFoundError: (error: unknown) =>
    error instanceof Error && /no such/.test(error.message),
  isProxmoxPermissionError: (error: unknown) =>
    error instanceof Error && /failed with 403\b/.test(error.message),
}))
vi.mock("@/modules/platform-settings/services/platform-setting", () => ({
  getPlatformSetting: async (key: string) =>
    key === "instances.creationEnabled" ? true : 0,
}))
vi.mock("@/modules/instances/queues/backup-queue", () => ({}))
vi.mock(
  "@/modules/instances/queues/delete-instance-queue",
  async (importOriginal) => ({
    ...(await importOriginal<typeof DeleteInstanceQueueModule>()),
    isHeldByDetachedDeletion: async (id: string) =>
      fake.heldAllocations.has(id),
  }),
)
vi.mock("@/modules/instances/queues/firewall-sync-queue", () => ({}))
vi.mock("@/modules/instances/queues/power-action-queue", () => ({}))
vi.mock("@/modules/instances/queues/provision-queue", () => ({
  addProvisionJob: async () => ({ jobId: "job" }),
}))

describe.skipIf(!TEST_DATABASE_URL)("instance IP addresses", () => {
  const run = randomUUID().slice(0, 8)
  const org = `ip-org-${run}`
  const user = `ip-user-${run}`
  const networkId = `net-${run}`
  const [firstIp, secondIp] = ["192.168.80.50", "192.168.80.51"]

  let db: (typeof DbModule)["db"]
  let schema: typeof SchemaModule
  let instances: ReturnType<typeof makeCaller>

  function makeCaller(
    createCallerFactory: (typeof InitModule)["createCallerFactory"],
    router: (typeof InstanceRouterModule)["instanceRouter"],
  ) {
    return createCallerFactory(router)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: org, userId: user },
        user: { email: `${user}@example.test`, id: user, name: user },
      },
    } as never)
  }

  function create(hostname: string) {
    return instances.create({
      hostname,
      operatingSystemId: `os-${run}`,
      resourcePlanId: `plan-${run}`,
      sshKeyId: `key-${run}`,
    })
  }

  function runDelete(instanceId: string) {
    return fake.processor!({ data: { instanceId } })
  }

  async function ipOf(instanceId: string) {
    const rows = await db
      .select({ ip: schema.ipAllocationTable.ipAddress })
      .from(schema.ipAllocationTable)
      .where(eq(schema.ipAllocationTable.instanceId, instanceId))
    return rows[0]?.ip
  }

  async function vmidOf(instanceId: string) {
    const [row] = await db
      .select({ vmid: schema.instanceTable.pveVmid })
      .from(schema.instanceTable)
      .where(eq(schema.instanceTable.id, instanceId))
    return row.vmid
  }

  /** What a delete request leaves behind for the worker. */
  async function requestDelete(instanceId: string) {
    await db.execute(
      sql`update instance set deleted_at = now(), status = 'pending_deletion' where id = ${instanceId}`,
    )
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    schema = await import("@/server/db/schema")
    const { instanceRouter } =
      await import("@/modules/instances/api/routers/instance")
    const { createCallerFactory } = await import("@/server/api/init")
    await import("@/modules/instances/workers/delete-instance-worker")

    instances = makeCaller(createCallerFactory, instanceRouter)

    await db.execute(
      sql`insert into organization (id, name, slug) values (${org}, 'I', ${org})`,
    )
    await db.execute(
      sql`insert into "user" (id, name, email) values (${user}, ${user}, ${`${user}@example.test`})`,
    )
    await db.execute(
      sql`insert into member (id, organization_id, user_id, role) values (${`m-${run}`}, ${org}, ${user}, 'owner')`,
    )
    await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${networkId}, ${networkId}, '192.168.80.0', '192.168.80.1', 80, '{1.1.1.1}')`)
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
    await db.insert(schema.sshKeyTable).values({
      fingerprint: `fp-${run}`,
      id: `key-${run}`,
      name: "key",
      organizationId: org,
      publicKey: `ssh-ed25519 ${run}`,
      type: "rsa",
      userId: user,
    })
  })

  beforeEach(async () => {
    await db.execute(
      sql`delete from ip_allocation where network_id = ${networkId}`,
    )
    await db.execute(sql`delete from instance where organization_id = ${org}`)
    fake.destroyed = []
    fake.heldAllocations.clear()
    fake.ipsetCalls = []
    fake.ipsets.clear()
    fake.outsidePool.clear()
    fake.reservations.clear()
    fake.vms.clear()
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(
      sql`delete from ip_allocation where network_id = ${networkId}`,
    )
    await db.execute(sql`delete from activity where organization_id = ${org}`)
    await db.execute(sql`delete from organization where id = ${org}`)
    await db.execute(sql`delete from "user" where id = ${user}`)
    await db.execute(sql`delete from network where id = ${networkId}`)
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

  it("skips an address that is allocated here but unknown to Kea", async () => {
    const stuck = await create("stuck-01")
    expect(await ipOf(stuck.instanceId)).toBe(firstIp)
    await requestDelete(stuck.instanceId)
    fake.reservations.clear()

    const next = await create("next-01")
    expect(await ipOf(next.instanceId)).toBe(secondIp)
  })

  it("skips an address Kea has reserved but nothing here allocated", async () => {
    fake.reservations.set(firstIp, "BC:00:00:00:00:01")

    const next = await create("next-02")
    expect(await ipOf(next.instanceId)).toBe(secondIp)
  })

  it("gives instances created at the same time their own address and VMID", async () => {
    const created = await Promise.all(
      ["same-01", "same-02", "same-03"].map((hostname) => create(hostname)),
    )

    const ips = await Promise.all(created.map((i) => ipOf(i.instanceId)))
    const vmids = await Promise.all(created.map((i) => vmidOf(i.instanceId)))
    expect(new Set(ips).size).toBe(3)
    expect(new Set(vmids).size).toBe(3)
  })

  it("deletes an instance whose VM was never created and frees its address", async () => {
    const { instanceId } = await create("no-vm-01")
    await requestDelete(instanceId)

    await runDelete(instanceId)

    expect(await ipOf(instanceId)).toBeUndefined()
    expect(fake.reservations.size).toBe(0)
  })

  it("keeps the address when Proxmox denies access to a VM that exists", async () => {
    const { instanceId } = await create("denied-01")
    fake.outsidePool.add(await vmidOf(instanceId))
    await requestDelete(instanceId)

    await expect(runDelete(instanceId)).rejects.toThrow(/403/)

    expect(await ipOf(instanceId)).toBe(firstIp)
    expect(fake.reservations.has(firstIp)).toBe(true)
  })

  it("destroys the instance's own VM", async () => {
    const { instanceId } = await create("own-vm-01")
    const vmid = await vmidOf(instanceId)
    fake.vms.add(vmid)
    await requestDelete(instanceId)

    await runDelete(instanceId)

    expect(fake.destroyed).toEqual([vmid])
  })

  it("never touches the VM of a newer instance that reused the VMID", async () => {
    const old = await create("old-01")
    await requestDelete(old.instanceId)
    const newer = await create("newer-01")
    const vmid = await vmidOf(newer.instanceId)
    expect(vmid).toBe(await vmidOf(old.instanceId))
    fake.vms.add(vmid)

    await runDelete(old.instanceId)

    expect(fake.destroyed).toEqual([])
    expect(await ipOf(old.instanceId)).toBeUndefined()
    expect(await ipOf(newer.instanceId)).toBe(secondIp)
  })

  describe("after the organization is deleted", () => {
    /** Drops the row like deleting the organization does. */
    async function detach(instanceId: string) {
      const [allocation] = await db
        .select({ id: schema.ipAllocationTable.id })
        .from(schema.ipAllocationTable)
        .where(eq(schema.ipAllocationTable.instanceId, instanceId))
      const data = {
        detached: {
          hostname: "detached",
          ipAllocationIds: [allocation.id],
          organizationId: org,
          pveVmid: await vmidOf(instanceId),
        },
        instanceId,
      }
      await db.execute(sql`delete from instance where id = ${instanceId}`)
      return { allocationId: allocation.id, data }
    }

    async function allocationCount() {
      return db.$count(
        schema.ipAllocationTable,
        eq(schema.ipAllocationTable.networkId, networkId),
      )
    }

    it("still destroys the VM and frees its address", async () => {
      const { instanceId } = await create("detached-01")
      const { data } = await detach(instanceId)
      fake.vms.add(data.detached.pveVmid)
      fake.ipsets.set(`org_${org}`, [firstIp])

      await fake.processor!({ data })

      expect(fake.destroyed).toEqual([data.detached.pveVmid])
      expect(await allocationCount()).toBe(0)
      expect(fake.reservations.size).toBe(0)
      expect(fake.ipsets.get(`org_${org}`)).toEqual([])
    })

    it("leaves an address alone that someone else got since", async () => {
      const { instanceId } = await create("detached-02")
      const { allocationId, data } = await detach(instanceId)
      await db.execute(
        sql`delete from ip_allocation where id = ${allocationId}`,
      )
      fake.reservations.clear()
      const next = await create("next-03")
      expect(await ipOf(next.instanceId)).toBe(firstIp)

      await fake.processor!({ data })

      expect(await ipOf(next.instanceId)).toBe(firstIp)
      expect(fake.reservations.has(firstIp)).toBe(true)
    })

    it("lets admins release the address only once no deletion holds it", async () => {
      const { adminAllocationRouter } =
        await import("@/modules/admin/api/routers/allocation")
      const { createCallerFactory } = await import("@/server/api/init")
      const admin = createCallerFactory(adminAllocationRouter)({
        db,
        headers: new Headers(),
        session: {
          session: { activeOrganizationId: null, userId: user },
          user: {
            email: `${user}@example.test`,
            id: user,
            image: null,
            name: user,
            role: "admin",
          },
        },
      } as never)
      const { instanceId } = await create("detached-03")
      const { allocationId } = await detach(instanceId)

      fake.heldAllocations.add(allocationId)
      await expect(admin.release({ id: allocationId })).rejects.toMatchObject({
        code: "CONFLICT",
      })
      expect(fake.reservations.has(firstIp)).toBe(true)

      fake.heldAllocations.clear()
      await expect(admin.release({ id: allocationId })).resolves.toEqual({
        ipAddress: firstIp,
      })
      await db.execute(
        sql`delete from activity where reference_id = ${allocationId}`,
      )
    })
  })

  describe("firewall address sets", () => {
    const orgSet = `org_${org}`

    async function provisionFirewall(instanceId: string) {
      const { configureInstanceFirewall } =
        await import("@/modules/instances/services/instance")
      const { getProxmoxClient } = await import("@/lib/proxmox")
      await configureInstanceFirewall(getProxmoxClient(), {
        adminCidr: "192.0.2.0/24",
        instanceId,
        internetAccess: true,
        organizationId: org,
        vmid: await vmidOf(instanceId),
      })
    }

    async function reconcile() {
      const { reconcileFirewallAddresses } =
        await import("@/modules/instances/services/firewall-address")
      const { getProxmoxClient } = await import("@/lib/proxmox")
      return reconcileFirewallAddresses(getProxmoxClient())
    }

    it("holds single addresses, never the whole network", async () => {
      const first = await create("set-01")
      const second = await create("set-02")
      await provisionFirewall(first.instanceId)
      await provisionFirewall(second.instanceId)

      expect(fake.ipsets.get(orgSet)).toEqual([firstIp, secondIp])
      expect(
        fake.ipsets.get(`${await vmidOf(first.instanceId)}/ipfilter-net0`),
      ).toEqual([firstIp])
      expect(
        fake.ipsets.get(`${await vmidOf(second.instanceId)}/ipfilter-net0`),
      ).toEqual([secondIp])
    })

    it("replaces a stored network, adding the address before removing it", async () => {
      const { instanceId } = await create("heal-01")
      const filter = `${await vmidOf(instanceId)}/ipfilter-net0`
      await db.execute(
        sql`update instance set status = 'running' where id = ${instanceId}`,
      )
      fake.ipsets.set(orgSet, ["192.168.80.0/24"])
      fake.ipsets.set(filter, ["192.168.80.0/24"])

      // It covers every instance in the database, so look at this one's sets.
      const ownCalls = () =>
        fake.ipsetCalls.filter(
          (call) =>
            call.startsWith(`${orgSet}:`) || call.startsWith(`${filter}:`),
        )

      expect((await reconcile()).failed).toBe(0)

      expect(fake.ipsets.get(orgSet)).toEqual([firstIp])
      expect(fake.ipsets.get(filter)).toEqual([firstIp])
      expect(ownCalls()).toEqual([
        `${filter}: add ${firstIp}`,
        `${filter}: remove 192.168.80.0/24`,
        `${orgSet}: add ${firstIp}`,
        `${orgSet}: remove 192.168.80.0/24`,
      ])

      fake.ipsetCalls = []
      await reconcile()
      expect(ownCalls()).toEqual([])
    })

    it("leaves out another organization's addresses", async () => {
      const mine = await create("mine-01")
      const theirs = await create("theirs-01")
      const otherOrg = `${org}-other`
      await db.execute(
        sql`insert into organization (id, name, slug) values (${otherOrg}, 'O', ${otherOrg})`,
      )
      try {
        await db.execute(
          sql`update instance set organization_id = ${otherOrg} where id = ${theirs.instanceId}`,
        )
        await provisionFirewall(mine.instanceId)
        expect(fake.ipsets.get(orgSet)).toEqual([firstIp])
      } finally {
        await db.execute(sql`delete from organization where id = ${otherOrg}`)
      }
    })

    it("drops a deleted instance's address and keeps the others", async () => {
      const gone = await create("gone-01")
      const stays = await create("stays-01")
      await provisionFirewall(gone.instanceId)
      await provisionFirewall(stays.instanceId)
      await requestDelete(gone.instanceId)

      await runDelete(gone.instanceId)

      expect(fake.ipsets.get(orgSet)).toEqual([secondIp])
    })
  })
})
