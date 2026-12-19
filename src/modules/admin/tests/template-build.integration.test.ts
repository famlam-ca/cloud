/**
 * Building Proxmox templates from cloud images (`admin.template.build.*` and
 * the template-build worker's `runTemplateBuild`) against a real Postgres,
 * with Proxmox, BullMQ and the checksum download replaced by in-memory fakes.
 * Every test runs in a transaction that is rolled back. Skipped unless
 * TEST_DATABASE_URL points at a migrated database.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/admin/tests/template-build
 */
import { TransactionRollbackError, and, eq, sql } from "drizzle-orm"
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

import type * as TemplateRouterModule from "@/modules/admin/api/routers/template"
import type * as TemplateBuildModule from "@/modules/admin/services/template-build"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"
import {
  activityTable,
  notificationTable,
  operatingSystemCategoryTable,
  operatingSystemFamilyTable,
  operatingSystemReleaseTable,
  operatingSystemTable,
  templateBuildTable,
  user,
} from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => {
  class NotFoundError extends Error {
    constructor(what: string) {
      super(`${what} does not exist`)
    }
  }
  class ForbiddenError extends Error {
    constructor(path: string) {
      super(`Permission check failed (${path}, VM.Audit)`)
    }
  }
  return {
    /** Whether a started VM installs the agent and turns itself off. */
    agentInstalls: true,
    /** Every Proxmox call, in order, as "<what> <detail>". */
    calls: [] as string[],
    /** Checksum list served next to the image, or null for 404. */
    checksumList: null as string | null,
    downloads: [] as Record<string, unknown>[],
    /** A task whose UPID contains this fails. */
    failTask: null as string | null,
    ForbiddenError,
    jobStates: new Map<string, string | null>(),
    /** Cloud network leases in Kea. A VM that starts gets two. */
    leases: [] as { address: string; hwaddr: string; if: string }[],
    /**
     * VMID → how many more cluster listings still show it as a plain VM once
     * it is a template, like Proxmox's lagging resource list.
     */
    listedAsVm: new Map<number, number>(),
    NotFoundError,
    /** Make OPNsense calls fail, as if it were unreachable. */
    opnsenseDown: false,
    /**
     * VMIDs held by VMs outside the platform's pool: the token cannot read
     * them, only learn from the cluster that they are taken.
     */
    outsidePool: new Set<number>(),
    /** Make listing the cluster's VMs fail, as if Proxmox were unreachable. */
    proxmoxDown: false,
    queued: [] as string[],
    /** Make reading a job's state fail, as if Redis were unreachable. */
    queueDown: false,
    running: new Set<number>(),
    seeds: [] as { content: string; data: Uint8Array; filename: string }[],
    storages: [] as { content: string; storage: string; type: string }[],
    vmConfigs: new Map<number, Record<string, unknown>>(),
    /** VMID → whether it is a template, on the platform's node. */
    vms: new Map<number, boolean>(),
    volumes: new Set<string>(),
  }
})

const { BUILD_MAC, OTHER_LEASE } = vi.hoisted(() => ({
  BUILD_MAC: "bc:24:11:00:00:01",
  OTHER_LEASE: {
    address: "192.168.80.50",
    hwaddr: "bc:24:11:00:00:99",
    if: "vlan0.80",
  },
}))

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    OPNSENSE_CLOUD_NETWORK_VLAN_ID: "80",
    PROXMOX_IMPORT_STORAGE: "local",
    PROXMOX_NODE: "node",
    PROXMOX_POOL: "cloud",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/modules/admin/queues/template-build-queue", () => ({
  addTemplateBuildJob: async ({ buildId }: { buildId: string }) => {
    fake.queued.push(buildId)
  },
  getTemplateBuildJobState: async (buildId: string) => {
    if (fake.queueDown) throw new Error("Redis is down")
    return fake.jobStates.has(buildId) ? fake.jobStates.get(buildId) : "active"
  },
}))
vi.mock("@/modules/instances/services/instance", () => ({
  isVmidFree: async (_proxmox: unknown, vmid: number) =>
    !fake.vms.has(vmid) && !fake.outsidePool.has(vmid),
  startInstance: async (_proxmox: unknown, vmid: number) => {
    fake.calls.push(`start ${vmid}`)
    fake.leases.push(
      { address: "192.168.80.60", hwaddr: BUILD_MAC, if: "vlan0.80" },
      { address: "192.168.80.61", hwaddr: BUILD_MAC, if: "vlan0.80" },
    )
    if (!fake.agentInstalls) fake.running.add(vmid)
    return { vmid }
  },
  stopInstanceIfRunning: async (_proxmox: unknown, vmid: number) => {
    if (fake.running.delete(vmid)) fake.calls.push(`stop ${vmid}`)
  },
  waitForProxmoxTask: async (_proxmox: unknown, upid: string) => {
    if (fake.failTask && upid.includes(fake.failTask)) {
      throw new Error(`Task ${upid} failed: import error`)
    }
  },
}))
vi.mock("@/lib/opnsense", () => ({
  opnsenseClient: {
    get: async () => {
      if (fake.opnsenseDown) throw new Error("OPNsense is down")
      return { data: { rows: [...fake.leases] } }
    },
    post: async (path: string) => {
      const address = path.split("/").at(-1)
      fake.calls.push(`release ${address}`)
      fake.leases = fake.leases.filter((lease) => lease.address !== address)
      return { data: { status: "ok" } }
    },
  },
}))
vi.mock("@/lib/proxmox", () => {
  function vm(vmid: number) {
    return {
      $delete: async () => {
        fake.calls.push(`destroy ${vmid}`)
        if (fake.running.has(vmid)) throw new Error(`VM ${vmid} is running`)
        if (!fake.vms.delete(vmid)) throw new fake.NotFoundError(`VM ${vmid}`)
        return `UPID:destroy:${vmid}`
      },
      config: {
        // Like a token scoped to the pool: any VMID it does not hold, free
        // or not, is a 403 rather than a 404.
        $get: async () => {
          if (!fake.vms.has(vmid)) throw new fake.ForbiddenError(`/vms/${vmid}`)
          return {
            // Proxmox writes the MAC address it generated in upper case.
            net0: `virtio=${BUILD_MAC.toUpperCase()},bridge=vmbr0,tag=80`,
            template: fake.vms.get(vmid) ? 1 : undefined,
          }
        },
        $post: async (params: Record<string, unknown>) => {
          fake.calls.push(`configure ${vmid}`)
          const { delete: removed, force: _force, ...changes } = params
          const config = { ...fake.vmConfigs.get(vmid), ...changes }
          delete config[String(removed)]
          fake.vmConfigs.set(vmid, config)
          return `UPID:configure:${vmid}`
        },
      },
      status: {
        current: {
          $get: async () => {
            if (!fake.running.has(vmid)) return { status: "stopped" }
            // Still on: let the build's deadline pass by the next check.
            vi.setSystemTime(Date.now() + 20 * 60_000)
            return { status: "running" }
          },
        },
      },
      template: {
        $post: async () => {
          fake.calls.push(`template ${vmid}`)
          fake.vms.set(vmid, true)
          return `UPID:template:${vmid}`
        },
      },
    }
  }
  function storage(id: string) {
    return {
      content: {
        $: (volume: string) => ({
          $delete: async () => {
            fake.calls.push(`delete-volume ${volume}`)
            if (!fake.volumes.delete(volume)) {
              throw new fake.NotFoundError(`volume ${volume}`)
            }
            return null
          },
        }),
      },
      "download-url": {
        $post: async (params: Record<string, unknown>) => {
          fake.calls.push(`download ${id}`)
          fake.downloads.push(params)
          fake.volumes.add(`${id}:import/${String(params.filename)}`)
          return `UPID:download:${id}`
        },
      },
    }
  }
  return {
    getProxmoxClient: () => ({
      cluster: {
        nextid: {
          $get: async ({ vmid }: { vmid: number }) => {
            if (fake.vms.has(vmid) || fake.outsidePool.has(vmid)) {
              throw new Error(`vmid: VM ${vmid} already exists`)
            }
            return vmid
          },
        },
        resources: {
          $get: async () => {
            if (fake.proxmoxDown) throw new Error("Proxmox is down")
            return [...fake.vms].map(([vmid, template]) => {
              const lag = fake.listedAsVm.get(vmid) ?? 0
              if (template && lag > 0) fake.listedAsVm.set(vmid, lag - 1)
              return {
                node: "node",
                template: template && lag === 0 ? 1 : 0,
                vmid,
              }
            })
          },
        },
      },
      nodes: {
        $: () => ({
          qemu: {
            $: vm,
            $post: async (params: Record<string, unknown>) => {
              const vmid = Number(params.vmid)
              fake.calls.push(`create ${vmid}`)
              if (fake.vms.has(vmid)) throw new Error("VM already exists")
              fake.vms.set(vmid, false)
              fake.vmConfigs.set(vmid, params)
              return `UPID:create:${vmid}`
            },
          },
          storage: {
            $: storage,
            $get: async () =>
              fake.storages.map((s) => ({ ...s, avail: 1e12, total: 2e12 })),
          },
        }),
      },
    }),
    isProxmoxAlreadyExistsError: (error: unknown) =>
      error instanceof Error && /already exists/.test(error.message),
    isProxmoxNotFoundError: (error: unknown) =>
      error instanceof fake.NotFoundError,
    isProxmoxPermissionError: (error: unknown) =>
      error instanceof fake.ForbiddenError,
    uploadToProxmoxStorage: async (file: {
      content: string
      data: Uint8Array
      filename: string
      storage: string
    }) => {
      fake.calls.push(`upload ${file.storage}`)
      fake.seeds.push(file)
      fake.volumes.add(`${file.storage}:import/${file.filename}`)
      return `UPID:upload:${file.storage}`
    },
  }
})

type Person = "admin" | "user"
type Tx = Parameters<Parameters<(typeof DbModule)["db"]["transaction"]>[0]>[0]

const IMAGE_URL =
  "https://images.example.test/resolute/current/resolute-server-cloudimg-amd64.img"
const SHA256 = "ab".repeat(32)

describe.skipIf(!TEST_DATABASE_URL)("template builds against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const userId = (person: Person) => `tbuild-${person}-${run}`
  const base = 300000 + Math.floor(Math.random() * 90000) * 8
  const vmid = base
  const otherVmid = base + 4

  let db: (typeof DbModule)["db"]
  let adminTemplateRouter: (typeof TemplateRouterModule)["adminTemplateRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]
  let runTemplateBuild: (typeof TemplateBuildModule)["runTemplateBuild"]
  let failTemplateBuild: (typeof TemplateBuildModule)["failTemplateBuild"]

  function templates(person: Person, tx: Tx) {
    const id = userId(person)
    return createCallerFactory(adminTemplateRouter)({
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

  /** Services take a DB; a transaction behaves the same for them. */
  function asDb(tx: Tx) {
    return tx as unknown as DB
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

  /** Users, a release and one template (inactive, at `vmid`). */
  async function seed(
    tx: Tx,
    template: Partial<typeof operatingSystemTable.$inferInsert> = {},
  ) {
    for (const person of ["admin", "user"] as const) {
      await tx.insert(user).values({
        email: `${userId(person)}@example.test`,
        id: userId(person),
        name: userId(person),
        role: person === "admin" ? "admin" : "user",
      })
    }
    const categoryId = randomUUID()
    const familyId = randomUUID()
    const releaseId = randomUUID()
    await tx.insert(operatingSystemCategoryTable).values({
      id: categoryId,
      name: `Cat ${run}`,
      slug: `cat-${run}`,
    })
    await tx.insert(operatingSystemFamilyTable).values({
      categoryId,
      id: familyId,
      name: `Fam ${run}`,
      slug: `fam-${run}`,
    })
    await tx
      .insert(operatingSystemReleaseTable)
      .values({ familyId, id: releaseId, version: "26.04" })

    const id = randomUUID()
    await tx.insert(operatingSystemTable).values({
      cloudInitEnabled: true,
      id,
      name: `Ubuntu ${run}`,
      pveVmid: vmid,
      releaseId,
      slug: `ubuntu-${run}`,
      status: "inactive",
      ...template,
    })
    return { id, releaseId }
  }

  function buildInput(id: string, overrides: Record<string, unknown> = {}) {
    return {
      activate: true,
      checksum: null,
      deletePrevious: true,
      diskStorage: "local-lvm",
      id,
      imageUrl: IMAGE_URL,
      importStorage: "local",
      targetVmid: null,
      ...overrides,
    }
  }

  async function buildRow(tx: Tx, id: string) {
    const [row] = await tx
      .select()
      .from(templateBuildTable)
      .where(eq(templateBuildTable.id, id))
    return row
  }

  /** Makes a build older than the grace period for lost jobs. */
  async function backdate(tx: Tx, buildId: string) {
    await tx
      .update(templateBuildTable)
      .set({ createdAt: sql`now() - interval '5 minutes'` })
      .where(eq(templateBuildTable.id, buildId))
  }

  async function templateRow(tx: Tx, id: string) {
    const [row] = await tx
      .select()
      .from(operatingSystemTable)
      .where(eq(operatingSystemTable.id, id))
    return row
  }

  async function activityTypes(tx: Tx, referenceId: string) {
    const rows = await tx
      .select({ type: activityTable.type })
      .from(activityTable)
      .where(eq(activityTable.referenceId, referenceId))
    return rows.map((r) => r.type).toSorted()
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ adminTemplateRouter } =
      await import("@/modules/admin/api/routers/template"))
    ;({ createCallerFactory } = await import("@/server/api/init"))
    ;({ failTemplateBuild, runTemplateBuild } =
      await import("@/modules/admin/services/template-build"))
  })

  beforeEach(() => {
    fake.agentInstalls = true
    fake.calls = []
    fake.checksumList = `${SHA256} *resolute-server-cloudimg-amd64.img\n`
    fake.downloads = []
    fake.failTask = null
    fake.jobStates = new Map()
    fake.listedAsVm = new Map()
    fake.leases = [OTHER_LEASE]
    fake.opnsenseDown = false
    fake.outsidePool = new Set()
    fake.proxmoxDown = false
    fake.queued = []
    fake.queueDown = false
    fake.running = new Set()
    fake.seeds = []
    fake.storages = [
      { content: "iso,vztmpl,import,backup", storage: "local", type: "dir" },
      { content: "images,rootdir", storage: "local-lvm", type: "lvmthin" },
    ]
    fake.vmConfigs = new Map()
    fake.vms = new Map()
    fake.volumes = new Set()
    vi.stubGlobal("fetch", async (url: string) => {
      if (fake.checksumList && String(url).endsWith("/SHA256SUMS")) {
        return new Response(fake.checksumList)
      }
      return new Response("not found", { status: 404 })
    })
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it("is for platform admins only", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const member = templates("user", tx)
      for (const call of [
        () => member.build.options({ id }),
        () => member.build.start(buildInput(id)),
      ]) {
        await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" })
      }
      expect(fake.queued).toEqual([])
    })
  })

  it("offers a first build with storages that can hold images", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx, { imageUrl: IMAGE_URL })
      const options = await templates("admin", tx).build.options({ id })

      expect(options).toMatchObject({
        defaults: {
          // From PROXMOX_IMPORT_STORAGE; the only disk storage otherwise.
          diskStorage: "local-lvm",
          importStorage: "local",
          targetVmid: null,
        },
        imageUrl: IMAGE_URL,
        lastBuild: null,
        proxmox: "missing",
      })
      expect(options.storages.import.map((s) => s.storage)).toEqual(["local"])
      expect(options.storages.disk.map((s) => s.storage)).toEqual(["local-lvm"])
    })
  })

  it("offers a rebuild at the next free VMID", async () => {
    await rolledBack(async (tx) => {
      fake.vms = new Map([
        [vmid, true],
        [vmid + 1, false],
      ])
      const { id } = await seed(tx)
      const options = await templates("admin", tx).build.options({ id })
      expect(options.proxmox).toBe("template")
      expect(options.defaults.targetVmid).toBe(vmid + 2)
    })
  })

  it("queues a first build and remembers the image", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )

      expect(fake.queued).toEqual([buildId])
      expect(await buildRow(tx, buildId)).toMatchObject({
        operatingSystemId: id,
        previousVmid: null,
        startedBy: userId("admin"),
        status: "queued",
        targetVmid: vmid,
      })
      expect((await templateRow(tx, id))?.imageUrl).toBe(IMAGE_URL)
      expect(await activityTypes(tx, id)).toEqual(["template_build_started"])
    })
  })

  it("refuses VMIDs held by a VM, bad storages and a second build", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)

      fake.vms.set(vmid, false)
      await expect(admin.build.start(buildInput(id))).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("not a template"),
      })
      fake.vms.delete(vmid)

      await expect(
        admin.build.start(buildInput(id, { importStorage: "local-lvm" })),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("Import content type"),
      })
      await expect(
        admin.build.start(buildInput(id, { diskStorage: "local" })),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      await expect(
        admin.build.start(buildInput(id, { diskStorage: "nope" })),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })

      await admin.build.start(buildInput(id))
      await expect(admin.build.start(buildInput(id))).rejects.toMatchObject({
        code: "CONFLICT",
      })
      expect(fake.queued).toHaveLength(1)
    })
  })

  it("lets a new build replace one whose job was lost", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)
      const { id: lost } = await admin.build.start(buildInput(id))
      fake.jobStates.set(lost, null)
      await backdate(tx, lost)

      const { id: next } = await admin.build.start(buildInput(id))
      expect(next).not.toBe(lost)
      expect(await buildRow(tx, lost)).toMatchObject({
        error: expect.stringContaining("removed from the queue"),
        status: "failed",
      })
    })
  })

  it("fails a build whose job was removed, so the list and deletes recover", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)
      const { id: buildId } = await admin.build.start(buildInput(id))
      fake.jobStates.set(buildId, null)

      // Just created: its job may simply not be queued yet.
      await admin.list()
      expect((await buildRow(tx, buildId))?.status).toBe("queued")

      // Unknown if the queue can't be read: leave it alone.
      await backdate(tx, buildId)
      fake.queueDown = true
      await admin.list()
      expect((await buildRow(tx, buildId))?.status).toBe("queued")

      fake.queueDown = false
      const row = (await admin.list()).find((t) => t.id === id)
      expect(row?.build).toMatchObject({
        error: expect.stringContaining("removed from the queue"),
        status: "failed",
      })
      await expect(admin.delete({ id })).resolves.toEqual({ id })
    })
  })

  it("fails a running build whose job finished without it, on delete", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)
      const { id: buildId } = await admin.build.start(buildInput(id))
      await tx
        .update(templateBuildTable)
        .set({ stage: "downloading", status: "running" })
        .where(eq(templateBuildTable.id, buildId))
      await backdate(tx, buildId)
      fake.jobStates.set(buildId, "completed")

      await expect(admin.delete({ id })).resolves.toEqual({ id })
    })
  })

  it("refuses VMIDs held by a VM outside the pool, naming the pool", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)

      fake.outsidePool.add(vmid)
      await expect(admin.build.start(buildInput(id))).rejects.toThrow(
        /VMID \d+ is taken by a VM HHN Cloud cannot access, most likely one outside pool cloud/,
      )
      expect(fake.queued).toHaveLength(0)
    })

    await rolledBack(async (tx) => {
      fake.vms = new Map([[vmid, true]])
      const { id } = await seed(tx, { status: "active" })
      const admin = templates("admin", tx)

      fake.outsidePool.add(vmid + 1)
      await expect(
        admin.build.start(buildInput(id, { targetVmid: vmid + 1 })),
      ).rejects.toThrow(/outside pool cloud/)
      expect(fake.queued).toHaveLength(0)
    })
  })

  it("checks a rebuild's VMID against the catalog and Proxmox", async () => {
    await rolledBack(async (tx) => {
      fake.vms = new Map([[vmid, true]])
      const { id, releaseId } = await seed(tx, { status: "active" })
      await tx.insert(operatingSystemTable).values({
        cloudInitEnabled: true,
        id: randomUUID(),
        name: `Other ${run}`,
        pveVmid: otherVmid,
        releaseId,
        slug: `other-${run}`,
        status: "inactive",
      })
      const admin = templates("admin", tx)

      await expect(admin.build.start(buildInput(id))).rejects.toMatchObject({
        code: "BAD_REQUEST",
      })
      await expect(
        admin.build.start(buildInput(id, { targetVmid: vmid })),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      await expect(
        admin.build.start(buildInput(id, { targetVmid: otherVmid })),
      ).rejects.toMatchObject({ code: "CONFLICT" })
      fake.vms.set(vmid + 1, false)
      await expect(
        admin.build.start(buildInput(id, { targetVmid: vmid + 1 })),
      ).rejects.toMatchObject({ code: "CONFLICT" })

      const { id: buildId } = await admin.build.start(
        buildInput(id, { targetVmid: vmid + 2 }),
      )
      expect(await buildRow(tx, buildId)).toMatchObject({
        previousVmid: vmid,
        targetVmid: vmid + 2,
      })
    })
  })

  it("builds the template, verifies the image and activates it", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )

      await runTemplateBuild(asDb(tx), buildId)

      const fileName = `ubuntu-${run}-${buildId.slice(0, 8)}.qcow2`
      expect(fake.downloads).toEqual([
        {
          checksum: SHA256,
          "checksum-algorithm": "sha256",
          content: "import",
          filename: fileName,
          url: IMAGE_URL,
        },
      ])
      expect(fake.vmConfigs.get(vmid)).toMatchObject({
        ide2: "local-lvm:cloudinit",
        name: `ubuntu-${run}`,
        pool: "cloud",
        scsi0: `local-lvm:0,import-from=local:import/${fileName}`,
      })
      expect(fake.vms.get(vmid)).toBe(true)
      expect(fake.volumes.size).toBe(0)

      expect(await buildRow(tx, buildId)).toMatchObject({
        checksum: SHA256,
        error: null,
        status: "succeeded",
        warning: null,
      })
      expect(await templateRow(tx, id)).toMatchObject({
        pveVmid: vmid,
        status: "active",
      })
      expect(await activityTypes(tx, id)).toEqual([
        "template_build_started",
        "template_built",
      ])
      const [notification] = await tx
        .select()
        .from(notificationTable)
        .where(
          and(
            eq(notificationTable.userId, userId("admin")),
            eq(notificationTable.type, "template_build"),
          ),
        )
      expect(notification).toMatchObject({ severity: "info" })
    })
  })

  it("waits for Proxmox to list the new template before finishing", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )
      fake.listedAsVm.set(vmid, 1)

      await runTemplateBuild(asDb(tx), buildId)

      // The stale listing was seen after the conversion, then the build
      // polled again until the template showed up.
      expect(fake.listedAsVm.get(vmid)).toBe(0)
      expect(await buildRow(tx, buildId)).toMatchObject({
        status: "succeeded",
      })
      expect(await templateRow(tx, id)).toMatchObject({
        pveVmid: vmid,
        status: "active",
      })
    })
  })

  it("builds without a checksum when none is published, if not asked to activate", async () => {
    await rolledBack(async (tx) => {
      fake.checksumList = null
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id, { activate: false }),
      )

      await runTemplateBuild(asDb(tx), buildId)

      expect(fake.downloads[0]).not.toHaveProperty("checksum")
      expect(await buildRow(tx, buildId)).toMatchObject({
        checksum: null,
        status: "succeeded",
      })
      expect((await templateRow(tx, id))?.status).toBe("inactive")
    })
  })

  it("rebuilds at a new VMID, switches over and removes the old template", async () => {
    await rolledBack(async (tx) => {
      fake.vms = new Map([[vmid, true]])
      const { id } = await seed(tx, { status: "active" })
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id, {
          checksum: `sha256:${"cd".repeat(32)}`,
          targetVmid: vmid + 2,
        }),
      )

      await runTemplateBuild(asDb(tx), buildId)

      // A checksum given by hand wins over the published one.
      expect(fake.downloads[0]).toMatchObject({ checksum: "cd".repeat(32) })
      expect(await templateRow(tx, id)).toMatchObject({
        pveVmid: vmid + 2,
        status: "active",
      })
      expect(fake.vms.has(vmid)).toBe(false)
      expect(fake.vms.get(vmid + 2)).toBe(true)
      expect(fake.calls.at(-1)).toBe(`destroy ${vmid}`)
    })
  })

  it("keeps the old template when asked to", async () => {
    await rolledBack(async (tx) => {
      fake.vms = new Map([[vmid, true]])
      const { id } = await seed(tx, { status: "active" })
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id, { deletePrevious: false, targetVmid: vmid + 2 }),
      )

      await runTemplateBuild(asDb(tx), buildId)

      expect(fake.vms.get(vmid)).toBe(true)
      expect((await templateRow(tx, id))?.pveVmid).toBe(vmid + 2)
    })
  })

  it("never destroys an old VMID that is no longer a template", async () => {
    await rolledBack(async (tx) => {
      fake.vms = new Map([[vmid, true]])
      const { id } = await seed(tx, { status: "active" })
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id, { targetVmid: vmid + 2 }),
      )
      // Someone turned the old template into a regular VM meanwhile.
      fake.vms.set(vmid, false)

      await runTemplateBuild(asDb(tx), buildId)

      expect(fake.vms.get(vmid)).toBe(false)
      expect(fake.calls).not.toContain(`destroy ${vmid}`)
      expect(await buildRow(tx, buildId)).toMatchObject({
        status: "succeeded",
        warning: expect.stringContaining("left alone"),
      })
    })
  })

  it("installs the guest agent before converting the VM", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )

      await runTemplateBuild(asDb(tx), buildId)

      expect(
        fake.calls.filter((call) => !call.startsWith("delete-volume")),
      ).toEqual([
        "download local",
        "upload local",
        `create ${vmid}`,
        `start ${vmid}`,
        "release 192.168.80.60",
        "release 192.168.80.61",
        `configure ${vmid}`,
        `template ${vmid}`,
      ])
      const [seedDisk] = fake.seeds
      expect(seedDisk).toMatchObject({
        content: "import",
        filename: `ubuntu-${run}-${buildId.slice(0, 8)}-seed.raw`,
      })
      expect(Buffer.from(seedDisk?.data ?? []).toString("latin1")).toContain(
        "qemu-guest-agent",
      )
      // On the instances' network while it installs, seed disk gone after.
      expect(fake.vmConfigs.get(vmid)).toMatchObject({
        agent: "enabled=1",
        net0: "virtio,bridge=vmbr0,tag=80",
      })
      expect(fake.vmConfigs.get(vmid)).not.toHaveProperty("scsi1")
      expect(fake.leases).toEqual([OTHER_LEASE])
    })
  })

  it("still finishes when the DHCP lease can't be released", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )
      fake.opnsenseDown = true

      await runTemplateBuild(asDb(tx), buildId)

      expect(await buildRow(tx, buildId)).toMatchObject({
        status: "succeeded",
        warning: null,
      })
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("OPNsense is down"),
      )
    })
    warn.mockRestore()
  })

  it("fails and removes the VM when the guest agent never gets installed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      await rolledBack(async (tx) => {
        const { id } = await seed(tx)
        const { id: buildId } = await templates("admin", tx).build.start(
          buildInput(id),
        )
        fake.agentInstalls = false

        await expect(runTemplateBuild(asDb(tx), buildId)).rejects.toThrow(
          /guest agent wasn't installed within 15 minutes.*VLAN 80/,
        )

        expect(fake.calls).not.toContain(`template ${vmid}`)
        // The address is released only once the VM can't ask for it again.
        expect(
          fake.calls.filter((c) => /^(stop|release|destroy) /.test(c)),
        ).toEqual([
          `stop ${vmid}`,
          "release 192.168.80.60",
          "release 192.168.80.61",
          `destroy ${vmid}`,
        ])
        expect(fake.leases).toEqual([OTHER_LEASE])
        expect(fake.vms.has(vmid)).toBe(false)
        expect(fake.volumes.size).toBe(0)
        expect(await buildRow(tx, buildId)).toMatchObject({
          stage: "installing",
          status: "failed",
          warning: null,
        })
        expect(await templateRow(tx, id)).toMatchObject({ status: "inactive" })
      })
    } finally {
      vi.useRealTimers()
    }
  }, 15_000)

  it("cleans up after a failed import and leaves the template as it was", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )
      fake.failTask = "create"

      await expect(runTemplateBuild(asDb(tx), buildId)).rejects.toThrow(
        /import error/,
      )

      expect(fake.vms.has(vmid)).toBe(false)
      expect(fake.volumes.size).toBe(0)
      expect(await buildRow(tx, buildId)).toMatchObject({
        error: expect.stringContaining("import error"),
        status: "failed",
      })
      expect(await templateRow(tx, id)).toMatchObject({
        pveVmid: vmid,
        status: "inactive",
      })
      expect(await activityTypes(tx, id)).toEqual([
        "template_build_failed",
        "template_build_started",
      ])

      // Failing again (the worker's failed handler) changes nothing.
      await failTemplateBuild(asDb(tx), buildId, "second time")
      expect((await buildRow(tx, buildId))?.error).toMatch(/import error/)
    })
  })

  it("removes the image but touches no VM when the download fails", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )
      fake.failTask = "download"

      await expect(runTemplateBuild(asDb(tx), buildId)).rejects.toThrow()
      expect(fake.calls).not.toContain(`destroy ${vmid}`)
      expect(fake.volumes.size).toBe(0)
    })
  })

  it("fails a build that was interrupted midway instead of resuming it", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const { id: buildId } = await templates("admin", tx).build.start(
        buildInput(id),
      )
      fake.vms.set(vmid, false)
      await tx
        .update(templateBuildTable)
        .set({ stage: "creating", status: "running", vmCreatedAt: new Date() })
        .where(eq(templateBuildTable.id, buildId))

      await runTemplateBuild(asDb(tx), buildId)

      expect(await buildRow(tx, buildId)).toMatchObject({
        error: expect.stringContaining("interrupted"),
        status: "failed",
      })
      expect(fake.vms.has(vmid)).toBe(false)
      expect(fake.calls).not.toContain(`create ${vmid}`)
    })
  })

  it("saves templates without a Proxmox template only while inactive", async () => {
    await rolledBack(async (tx) => {
      const { releaseId } = await seed(tx)
      const admin = templates("admin", tx)
      const input = {
        cloudInitEnabled: true,
        imageUrl: null,
        name: `New ${run}`,
        pveVmid: otherVmid,
        releaseId,
        slug: `new-${run}`,
        status: "inactive" as const,
      }

      for (const imageUrl of [null, IMAGE_URL]) {
        await expect(
          admin.create({ ...input, imageUrl, status: "active" }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      }
      await expect(
        admin.create({ ...input, status: "deprecated" }),
      ).resolves.toMatchObject({ proxmox: "missing" })
      await expect(
        admin.create({
          ...input,
          imageUrl: IMAGE_URL,
          pveVmid: otherVmid + 1,
          slug: `new-image-${run}`,
        }),
      ).resolves.toMatchObject({ proxmox: "missing" })

      // A regular VM at the VMID is refused whatever the status.
      fake.vms.set(otherVmid + 2, false)
      await expect(
        admin.create({
          ...input,
          pveVmid: otherVmid + 2,
          slug: `new-vm-${run}`,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
    })
  })

  it("activates a template only once Proxmox has it", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)

      await expect(
        admin.update({ id, status: "active" }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("Save it as inactive"),
      })
      // Other edits of an inactive template without one are fine.
      await expect(
        admin.update({ id, name: `Renamed ${run}` }),
      ).resolves.toMatchObject({ id })

      fake.vms.set(vmid, true)
      await expect(
        admin.update({ id, status: "active" }),
      ).resolves.toMatchObject({ id })
      expect((await templateRow(tx, id))?.status).toBe("active")
    })
  })

  it("lists a template by its VM config while the cluster list lags", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)
      fake.vms.set(vmid, true)
      fake.listedAsVm.set(vmid, 10)

      const row = (await admin.list()).find((t) => t.id === id)
      expect(row?.proxmox).toBe("template")
    })
  })

  it("suggests the next free VMID for a new template", async () => {
    await rolledBack(async (tx) => {
      await seed(tx)
      await expect(templates("user", tx).nextVmid()).rejects.toMatchObject({
        code: "FORBIDDEN",
      })

      const admin = templates("admin", tx)
      fake.vms = new Map([[vmid + 1, false]])
      await expect(admin.nextVmid()).resolves.toEqual({
        proxmoxChecked: true,
        vmid: vmid + 2,
      })

      fake.proxmoxDown = true
      await expect(admin.nextVmid()).resolves.toEqual({
        proxmoxChecked: false,
        vmid: vmid + 1,
      })
    })
  })

  describe("creating a release with the template", () => {
    function templateInput(releaseId: string | null) {
      return {
        cloudInitEnabled: true,
        imageUrl: null,
        name: `Created ${run}`,
        pveVmid: otherVmid,
        releaseId,
        slug: `created-${run}`,
        status: "inactive" as const,
      }
    }
    const newFamily = {
      categoryId: null,
      icon: "logo:rocky-linux",
      kind: "new" as const,
      name: `Rocky ${run}`,
      slug: `rocky-${run}`,
    }

    async function releaseOf(tx: Tx, templateId: string) {
      const template = await tx.query.operatingSystemTable.findFirst({
        where: eq(operatingSystemTable.id, templateId),
        with: { release: { with: { family: { with: { category: true } } } } },
      })
      return template?.release
    }

    it("creates a new family in the Linux category, and the release", async () => {
      await rolledBack(async (tx) => {
        await seed(tx)
        const { id } = await templates("admin", tx).create({
          ...templateInput(null),
          newRelease: {
            codename: null,
            family: newFamily,
            isLts: false,
            version: "9",
          },
        })

        const release = await releaseOf(tx, id)
        expect(release).toMatchObject({
          family: {
            category: { slug: "linux" },
            icon: "logo:rocky-linux",
            slug: `rocky-${run}`,
          },
          isLts: false,
          version: "9",
        })
        const logged = await tx
          .select({ type: activityTable.type })
          .from(activityTable)
          .where(eq(activityTable.actorId, userId("admin")))
        expect(logged.map((r) => r.type)).toEqual(
          expect.arrayContaining([
            "os_family_created",
            "os_release_created",
            "template_created",
          ]),
        )
      })
    })

    it("reuses an existing family and an existing release", async () => {
      await rolledBack(async (tx) => {
        const { releaseId } = await seed(tx)
        const [existing] = await tx
          .select()
          .from(operatingSystemReleaseTable)
          .where(eq(operatingSystemReleaseTable.id, releaseId))
        const admin = templates("admin", tx)

        const { id: sameRelease } = await admin.create({
          ...templateInput(null),
          newRelease: {
            codename: "ignored",
            family: { id: existing!.familyId, kind: "existing" },
            isLts: true,
            version: existing!.version,
          },
        })
        expect((await releaseOf(tx, sameRelease))?.id).toBe(releaseId)

        const { id: newVersion } = await admin.create({
          ...templateInput(null),
          newRelease: {
            codename: "noble numbat",
            family: { id: existing!.familyId, kind: "existing" },
            isLts: true,
            version: "24.04",
          },
          pveVmid: otherVmid + 1,
          slug: `created-2-${run}`,
        })
        expect(await releaseOf(tx, newVersion)).toMatchObject({
          codename: "noble numbat",
          familyId: existing!.familyId,
          isLts: true,
          version: "24.04",
        })
      })
    })

    it("leaves no family or release behind when the template fails", async () => {
      await rolledBack(async (tx) => {
        await seed(tx)
        const admin = templates("admin", tx)

        await expect(
          admin.create({
            ...templateInput(null),
            newRelease: {
              codename: null,
              family: newFamily,
              isLts: false,
              version: "9",
            },
            slug: `ubuntu-${run}`, // taken by the seeded template
          }),
        ).rejects.toMatchObject({ code: "CONFLICT" })

        const families = await tx
          .select()
          .from(operatingSystemFamilyTable)
          .where(eq(operatingSystemFamilyTable.slug, `rocky-${run}`))
        expect(families).toEqual([])
      })
    })

    it("needs exactly one of an existing or a new release", async () => {
      await rolledBack(async (tx) => {
        const { releaseId } = await seed(tx)
        const admin = templates("admin", tx)
        const newRelease = {
          codename: null,
          family: newFamily,
          isLts: false,
          version: "9",
        }

        await expect(admin.create(templateInput(null))).rejects.toMatchObject({
          code: "BAD_REQUEST",
        })
        await expect(
          admin.create({ ...templateInput(releaseId), newRelease }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" })
        await expect(
          admin.create({
            ...templateInput(null),
            newRelease: {
              ...newRelease,
              family: { id: "no-such-family", kind: "existing" },
            },
          }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      })
    })

    it("refuses a new family whose slug is taken", async () => {
      await rolledBack(async (tx) => {
        await seed(tx)
        await expect(
          templates("admin", tx).create({
            ...templateInput(null),
            newRelease: {
              codename: null,
              family: { ...newFamily, slug: `fam-${run}` },
              isLts: false,
              version: "9",
            },
          }),
        ).rejects.toMatchObject({ code: "CONFLICT" })
      })
    })
  })

  it("shows build progress in the list and blocks deletes meanwhile", async () => {
    await rolledBack(async (tx) => {
      const { id } = await seed(tx)
      const admin = templates("admin", tx)
      const { id: buildId } = await admin.build.start(buildInput(id))

      const row = (await admin.list()).find((t) => t.id === id)
      expect(row).toMatchObject({
        build: { id: buildId, status: "queued" },
        imageUrl: IMAGE_URL,
        proxmox: "missing",
      })
      await expect(admin.delete({ id })).rejects.toMatchObject({
        code: "CONFLICT",
      })
      await expect(
        admin.update({ id, pveVmid: otherVmid }),
      ).rejects.toMatchObject({ code: "CONFLICT" })
    })
  })
})
