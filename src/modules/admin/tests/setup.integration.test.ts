/**
 * The first-run setup procedures (`admin.setup.*`) against a real Postgres,
 * with Proxmox and OPNsense replaced by in-memory fakes. Every test runs in a
 * transaction that is rolled back, because the starter catalog is global.
 * Skipped unless TEST_DATABASE_URL points at a migrated database.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/admin/tests
 */
import { TransactionRollbackError, eq, inArray } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import type * as SetupRouterModule from "@/modules/admin/api/routers/setup"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"
import {
  networkTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
  operatingSystemTable,
  resourcePlanTable,
} from "@/server/db/schema"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => {
  class NotFoundError extends Error {}
  return {
    NotFoundError,
    /** Make every Proxmox call throw, as if it were unreachable. */
    proxmoxDown: false,
    /** The Kea subnet OPNsense reports, or null if it is unreachable. */
    subnet: null as Record<string, string> | null,
    vlanId: String(3000 + Math.floor(Math.random() * 900)),
    /** VMID → whether it is a template, on the platform's node. */
    vms: new Map<number, boolean>(),
  }
})

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    OPNSENSE_CLOUD_NETWORK_VLAN_ID: fake.vlanId,
    OPNSENSE_SUBNET_UUID: "kea-subnet",
    PROXMOX_NODE: "node",
    PROXMOX_POOL: "cloud",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/lib/opnsense", () => ({
  opnsenseClient: {
    get: async () => {
      if (!fake.subnet) throw new Error("OPNsense is down")
      return { data: { rows: [fake.subnet] } }
    },
  },
}))
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => ({
    cluster: {
      resources: {
        $get: async () => {
          if (fake.proxmoxDown) throw new Error("Proxmox is down")
          return [...fake.vms].map(([vmid, template]) => ({
            name: `vm-${vmid}`,
            node: "node",
            template: template ? 1 : 0,
            vmid,
          }))
        },
      },
    },
    nodes: {
      $: () => ({
        qemu: {
          $: (vmid: number) => ({
            config: {
              $get: async () => {
                if (fake.proxmoxDown) throw new Error("Proxmox is down")
                if (!fake.vms.has(vmid)) throw new fake.NotFoundError()
                return { template: fake.vms.get(vmid) ? 1 : undefined }
              },
            },
          }),
        },
      }),
    },
  }),
  isProxmoxNotFoundError: (error: unknown) =>
    error instanceof fake.NotFoundError,
}))

type Person = "admin" | "user"
type Tx = Parameters<Parameters<(typeof DbModule)["db"]["transaction"]>[0]>[0]

describe.skipIf(!TEST_DATABASE_URL)("admin setup against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const userId = (person: Person) => `setup-${person}-${run}`
  const base = 700000 + Math.floor(Math.random() * 90000) * 4
  const ubuntuVmid = base
  const debianVmid = base + 1

  const network = {
    dnsServers: ["10.77.0.254", "1.1.1.1"],
    gateway: "10.77.0.254",
    name: `Cloud ${run}`,
    subnet: "10.77.0.9/24",
  }
  const bothTemplates = [
    { pveVmid: ubuntuVmid, slug: "ubuntu-26.04-lts" as const },
    { pveVmid: debianVmid, slug: "debian-13" as const },
  ]

  let db: (typeof DbModule)["db"]
  let adminSetupRouter: (typeof SetupRouterModule)["adminSetupRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]

  function setup(person: Person, tx: Tx) {
    const id = userId(person)
    return createCallerFactory(adminSetupRouter)({
      db: tx,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: null, userId: id },
        user: {
          email: `${id}@example.test`,
          id,
          image: null,
          name: id,
          role: person === "admin" ? "admin" : "user",
        },
      },
    } as never)
  }

  /** Runs `fn` in a transaction that is always rolled back. */
  async function rolledBack(fn: (tx: Tx) => Promise<void>) {
    await db
      .transaction(async (tx) => {
        await fn(tx)
        tx.rollback()
      })
      .catch((error: unknown) => {
        if (!(error instanceof TransactionRollbackError)) throw error
      })
  }

  async function templatesIn(tx: Tx) {
    return tx
      .select({
        pveVmid: operatingSystemTable.pveVmid,
        slug: operatingSystemTable.slug,
        status: operatingSystemTable.status,
      })
      .from(operatingSystemTable)
      .where(
        inArray(operatingSystemTable.slug, ["ubuntu-26.04-lts", "debian-13"]),
      )
      .orderBy(operatingSystemTable.slug)
  }

  async function networkIn(tx: Tx) {
    const [row] = await tx
      .select()
      .from(networkTable)
      .where(eq(networkTable.vlanId, Number(fake.vlanId)))
    return row
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ adminSetupRouter } = await import("@/modules/admin/api/routers/setup"))
    ;({ createCallerFactory } = await import("@/server/api/init"))
  })

  beforeEach(() => {
    fake.proxmoxDown = false
    fake.vms = new Map([[ubuntuVmid, true]])
    fake.subnet = {
      description: "Cloud VLAN",
      "option_data.domain_name_servers": "10.77.0.254,1.1.1.1",
      "option_data.routers": "10.77.0.254",
      subnet: "10.77.0.0/24",
      uuid: "kea-subnet",
    }
  })

  it("is for platform admins only", async () => {
    await rolledBack(async (tx) => {
      const user = setup("user", tx)
      for (const call of [
        () => user.status(),
        () => user.starter(),
        () => user.seed({ network, templates: bothTemplates }),
      ]) {
        await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" })
      }
      expect(await templatesIn(tx)).toEqual([])
    })
  })

  it("adds templates (active only if in Proxmox), plans and the network", async () => {
    await rolledBack(async (tx) => {
      const result = await setup("admin", tx).seed({
        network,
        templates: bothTemplates,
      })

      expect(result.templates).toEqual([
        expect.objectContaining({
          created: true,
          proxmox: "template",
          slug: "ubuntu-26.04-lts",
          status: "active",
        }),
        expect.objectContaining({
          created: true,
          proxmox: "missing",
          slug: "debian-13",
          status: "inactive",
        }),
      ])
      expect(result.plans).toEqual({ created: 4, total: 4 })
      expect(result.network).toEqual({ created: true })

      expect(await templatesIn(tx)).toEqual([
        { pveVmid: debianVmid, slug: "debian-13", status: "inactive" },
        { pveVmid: ubuntuVmid, slug: "ubuntu-26.04-lts", status: "active" },
      ])
      const releases = await tx
        .select({
          family: operatingSystemFamilyTable.slug,
          version: operatingSystemReleaseTable.version,
        })
        .from(operatingSystemReleaseTable)
        .innerJoin(
          operatingSystemFamilyTable,
          eq(
            operatingSystemFamilyTable.id,
            operatingSystemReleaseTable.familyId,
          ),
        )
        .where(inArray(operatingSystemReleaseTable.version, ["26.04", "13"]))
      expect(releases).toEqual(
        expect.arrayContaining([
          { family: "debian", version: "13" },
          { family: "ubuntu", version: "26.04" },
        ]),
      )
      expect(releases).toHaveLength(2)

      const families = await tx
        .select({
          icon: operatingSystemFamilyTable.icon,
          name: operatingSystemFamilyTable.name,
          slug: operatingSystemFamilyTable.slug,
        })
        .from(operatingSystemFamilyTable)
        .where(inArray(operatingSystemFamilyTable.slug, ["ubuntu", "debian"]))
      expect(families).toEqual(
        expect.arrayContaining([
          { icon: "logo:debian", name: "Debian", slug: "debian" },
          { icon: "logo:ubuntu", name: "Ubuntu", slug: "ubuntu" },
        ]),
      )

      const plans = await tx
        .select({
          icon: resourcePlanTable.icon,
          slug: resourcePlanTable.slug,
          status: resourcePlanTable.status,
        })
        .from(resourcePlanTable)
        .where(
          inArray(resourcePlanTable.slug, [
            "micro",
            "small",
            "medium",
            "large",
          ]),
        )
      expect(plans).toHaveLength(4)
      expect(plans.every((p) => p.status === "active")).toBe(true)
      expect(plans.every((p) => p.icon?.startsWith("glyph:"))).toBe(true)

      expect(await networkIn(tx)).toMatchObject({
        cidr: 24,
        dnsServers: ["10.77.0.254", "1.1.1.1"],
        gateway: "10.77.0.254",
        name: network.name,
        network: "10.77.0.0",
      })

      expect(await setup("admin", tx).status()).toEqual({ needed: false })
    })
  })

  it("changes nothing when run again", async () => {
    await rolledBack(async (tx) => {
      const admin = setup("admin", tx)
      await admin.seed({ network, templates: bothTemplates })
      // Even with Proxmox now having both, nothing existing is touched.
      fake.vms.set(debianVmid, true)
      const again = await admin.seed({
        network: { ...network, name: `Other ${run}` },
        templates: bothTemplates,
      })

      expect(again.templates.map((t) => t.created)).toEqual([false, false])
      expect(again.plans).toEqual({ created: 0, total: 4 })
      expect(again.network).toEqual({ created: false })
      expect((await templatesIn(tx)).map((t) => t.status)).toEqual([
        "inactive",
        "active",
      ])
      expect((await networkIn(tx))?.name).toBe(network.name)
    })
  })

  it("only adds the templates that were chosen", async () => {
    await rolledBack(async (tx) => {
      const result = await setup("admin", tx).seed({
        network,
        templates: [bothTemplates[1]],
      })
      expect(result.templates.map((t) => t.slug)).toEqual(["debian-13"])
      expect((await templatesIn(tx)).map((t) => t.slug)).toEqual(["debian-13"])
    })
  })

  it("refuses a VMID that is a plain VM and writes nothing", async () => {
    fake.vms.set(debianVmid, false)
    await rolledBack(async (tx) => {
      await expect(
        setup("admin", tx).seed({ network, templates: bothTemplates }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining(`VMID ${debianVmid} is a VM`),
      })
      expect(await templatesIn(tx)).toEqual([])
      expect(await networkIn(tx)).toBeUndefined()
    })
  })

  it("adds templates as inactive when Proxmox can't be reached", async () => {
    fake.proxmoxDown = true
    await rolledBack(async (tx) => {
      const result = await setup("admin", tx).seed({
        network,
        templates: bothTemplates,
      })
      expect(result.templates.map((t) => [t.proxmox, t.status])).toEqual([
        ["unknown", "inactive"],
        ["unknown", "inactive"],
      ])
    })
  })

  it("refuses invalid input", async () => {
    await rolledBack(async (tx) => {
      const admin = setup("admin", tx)
      await expect(
        admin.seed({
          network: { ...network, gateway: "10.78.0.1" },
          templates: [],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      await expect(
        admin.seed({
          network: null,
          templates: [
            { pveVmid: ubuntuVmid, slug: "ubuntu-26.04-lts" },
            { pveVmid: ubuntuVmid, slug: "debian-13" },
          ],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
    })
  })

  it("prefills the network from Kea and lists the node's VMs", async () => {
    fake.vms.set(debianVmid, false)
    await rolledBack(async (tx) => {
      const context = await setup("admin", tx).starter()
      expect(context.network).toEqual({
        error: null,
        existing: null,
        suggested: {
          dnsServers: ["10.77.0.254", "1.1.1.1"],
          gateway: "10.77.0.254",
          name: "Cloud VLAN",
          subnet: "10.77.0.0/24",
        },
        vlanId: Number(fake.vlanId),
      })
      expect(context.proxmox).toMatchObject({
        error: null,
        node: "node",
        pool: "cloud",
      })
      expect(context.proxmox.vms).toEqual(
        expect.arrayContaining([
          { name: `vm-${ubuntuVmid}`, template: true, vmid: ubuntuVmid },
          { name: `vm-${debianVmid}`, template: false, vmid: debianVmid },
        ]),
      )
    })
  })

  it("reports unreachable services instead of failing, and an existing network", async () => {
    fake.proxmoxDown = true
    fake.subnet = null
    await rolledBack(async (tx) => {
      const admin = setup("admin", tx)
      await admin.seed({ network, templates: [] })
      const context = await admin.starter()

      expect(context.proxmox.error).toBe("Proxmox is down")
      expect(context.network.error).toBe("OPNsense is down")
      expect(context.network.existing).toEqual({
        cidr: 24,
        name: network.name,
        network: "10.77.0.0",
      })
    })
  })

  it("leaves gateway and DNS blank when Kea collects them from the interface", async () => {
    fake.subnet = {
      "option_data.domain_name_servers": "",
      "option_data.routers": "",
      subnet: "10.77.0.0/24",
      uuid: "kea-subnet",
    }
    await rolledBack(async (tx) => {
      const { network: suggested } = await setup("admin", tx).starter()
      expect(suggested.suggested).toEqual({
        dnsServers: [],
        gateway: "",
        name: "Cloud network",
        subnet: "10.77.0.0/24",
      })
    })
  })
})
