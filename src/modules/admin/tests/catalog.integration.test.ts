/**
 * Catalog icons, OS categories and OS families (`admin.template.category`,
 * `admin.template.family`, `admin.catalogImage`, plan icons) against a real
 * Postgres. Every test runs in a transaction that is rolled back. Skipped
 * unless TEST_DATABASE_URL points at a migrated database.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/admin/tests/catalog
 */
import { TransactionRollbackError, eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as CatalogImageRouterModule from "@/modules/admin/api/routers/catalog-image"
import type * as PlanRouterModule from "@/modules/admin/api/routers/plan"
import type * as TemplateRouterModule from "@/modules/admin/api/routers/template"
import type * as OperatingSystemRouterModule from "@/modules/catalog/api/routers/operating-system"
import type * as ResourcePlanRouterModule from "@/modules/catalog/api/routers/resource-plan"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"
import { catalogImageTable, operatingSystemTable } from "@/server/db/schema"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    PROXMOX_NODE: "node",
    PROXMOX_POOL: "cloud",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => ({}),
  isProxmoxNotFoundError: () => false,
}))

type Person = "admin" | "user"
type Tx = Parameters<Parameters<(typeof DbModule)["db"]["transaction"]>[0]>[0]

const svg = (fill: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${fill}"/></svg>`,
  ).toString("base64")

describe.skipIf(!TEST_DATABASE_URL)("catalog icons against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const userId = (person: Person) => `catalog-${person}-${run}`

  let db: (typeof DbModule)["db"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]
  let createTRPCRouter: (typeof InitModule)["createTRPCRouter"]
  let routers: {
    catalogImage: (typeof CatalogImageRouterModule)["adminCatalogImageRouter"]
    operatingSystem: (typeof OperatingSystemRouterModule)["operatingSystemRouter"]
    plan: (typeof PlanRouterModule)["adminPlanRouter"]
    resourcePlan: (typeof ResourcePlanRouterModule)["resourcePlanRouter"]
    template: (typeof TemplateRouterModule)["adminTemplateRouter"]
  }

  function caller(person: Person, tx: Tx) {
    const id = userId(person)
    const router = createTRPCRouter({
      admin: createTRPCRouter({
        catalogImage: routers.catalogImage,
        plan: routers.plan,
        template: routers.template,
      }),
      operatingSystem: routers.operatingSystem,
      resourcePlan: routers.resourcePlan,
    })
    return createCallerFactory(router)({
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

  async function bsdFamily(tx: Tx) {
    const admin = caller("admin", tx)
    const category = await admin.admin.template.category.create({
      icon: "glyph:terminal",
      name: `BSD ${run}`,
      slug: `bsd-${run}`,
    })
    const family = await admin.admin.template.family.create({
      categoryId: category.id,
      icon: "logo:freebsd",
      name: `FreeBSD ${run}`,
      slug: `freebsd-${run}`,
    })
    return { admin, category, family }
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ createCallerFactory, createTRPCRouter } =
      await import("@/server/api/init"))
    routers = {
      catalogImage: (await import("@/modules/admin/api/routers/catalog-image"))
        .adminCatalogImageRouter,
      operatingSystem: (
        await import("@/modules/catalog/api/routers/operating-system")
      ).operatingSystemRouter,
      plan: (await import("@/modules/admin/api/routers/plan")).adminPlanRouter,
      resourcePlan: (
        await import("@/modules/catalog/api/routers/resource-plan")
      ).resourcePlanRouter,
      template: (await import("@/modules/admin/api/routers/template"))
        .adminTemplateRouter,
    }
  })

  it("is for platform admins only", async () => {
    await rolledBack(async (tx) => {
      const user = caller("user", tx).admin
      for (const call of [
        () => user.catalogImage.list(),
        () =>
          user.catalogImage.upload({ data: svg("#f00"), fileName: "x.svg" }),
        () => user.template.category.list(),
        () =>
          user.template.category.create({ icon: null, name: "X", slug: "xx" }),
        () => user.template.family.list(),
        () =>
          user.template.family.create({
            categoryId: "x",
            icon: null,
            name: "X",
            slug: "xx",
          }),
      ]) {
        await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" })
      }
    })
  })

  it("serves new categories and families with their icons in the public catalog", async () => {
    await rolledBack(async (tx) => {
      const { admin, category, family } = await bsdFamily(tx)
      const release = await admin.admin.template.release.create({
        codename: null,
        familyId: family.id,
        isLts: false,
        version: "14.2",
      })
      await tx.insert(operatingSystemTable).values({
        id: randomUUID(),
        name: `FreeBSD 14.2 ${run}`,
        pveVmid: 1_500_000 + Math.floor(Math.random() * 100_000),
        releaseId: release.id,
        slug: `freebsd-14-2-${run}`,
        status: "active",
      })

      const publicCaller = caller("user", tx)
      const categories = await publicCaller.operatingSystem.category.list()
      expect(categories).toContainEqual(
        expect.objectContaining({
          icon: "glyph:terminal",
          id: category.id,
          name: `BSD ${run}`,
          slug: `bsd-${run}`,
        }),
      )

      const images = await publicCaller.operatingSystem.list()
      const image = images.find((os) => os.slug === `freebsd-14-2-${run}`)
      expect(image?.release?.family).toMatchObject({
        category: { icon: "glyph:terminal", id: category.id },
        icon: "logo:freebsd",
        name: `FreeBSD ${run}`,
        slug: `freebsd-${run}`,
      })

      const releases = await admin.admin.template.release.list()
      expect(releases.find((r) => r.id === release.id)).toMatchObject({
        family: { name: `FreeBSD ${run}` },
        templateCount: 1,
      })
    })
  })

  it("keeps an icon when an update leaves it out, and resets it with null", async () => {
    await rolledBack(async (tx) => {
      const { admin, family } = await bsdFamily(tx)
      const find = async () =>
        (await admin.admin.template.family.list()).find(
          (f) => f.id === family.id,
        )

      await admin.admin.template.family.update({
        id: family.id,
        name: `FreeBSD renamed ${run}`,
      })
      expect(await find()).toMatchObject({
        icon: "logo:freebsd",
        name: `FreeBSD renamed ${run}`,
      })

      await admin.admin.template.family.update({ icon: null, id: family.id })
      expect((await find())?.icon).toBeNull()
    })
  })

  it("refuses icons that don't exist", async () => {
    await rolledBack(async (tx) => {
      const { admin, family } = await bsdFamily(tx)
      await expect(
        admin.admin.template.family.update({
          icon: "glyph:no-such-glyph",
          id: family.id,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      await expect(
        admin.admin.template.family.update({
          icon: `image:${randomUUID()}`,
          id: family.id,
        }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("doesn't exist"),
      })
    })
  })

  it("stores an upload once and lets plans use it", async () => {
    await rolledBack(async (tx) => {
      const admin = caller("admin", tx)
      const fill = `#${run.slice(0, 6)}`
      const first = await admin.admin.catalogImage.upload({
        data: svg(fill),
        fileName: "gpu_plan.svg",
      })
      expect(first).toMatchObject({
        contentType: "image/svg+xml",
        icon: `image:${first.id}`,
        name: "gpu plan",
      })
      const again = await admin.admin.catalogImage.upload({
        data: svg(fill),
        fileName: "copy.svg",
      })
      expect(again.id).toBe(first.id)
      expect(
        (await admin.admin.catalogImage.list()).filter(
          (i) => i.id === first.id,
        ),
      ).toHaveLength(1)

      const plan = await admin.admin.plan.create({
        cores: 4,
        description: "For training models",
        disk: 40,
        icon: first.icon,
        memory: 4096,
        name: "GPU",
        slug: `gpu-${run}`,
        status: "active",
      })
      const plans = await caller("user", tx).resourcePlan.list()
      expect(plans.find((p) => p.id === plan.id)?.icon).toBe(first.icon)
    })
  })

  it("refuses unsafe or unknown uploads", async () => {
    await rolledBack(async (tx) => {
      const admin = caller("admin", tx).admin.catalogImage
      await expect(
        admin.upload({
          data: Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
          ).toString("base64"),
          fileName: "evil.svg",
        }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("scripts"),
      })
      await expect(
        admin.upload({
          data: Buffer.from("GIF89a").toString("base64"),
          fileName: "x.gif",
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
    })
  })

  it("won't delete a category or family that is still in use", async () => {
    await rolledBack(async (tx) => {
      const { admin, category, family } = await bsdFamily(tx)
      await admin.admin.template.release.create({
        codename: null,
        familyId: family.id,
        isLts: false,
        version: "14.2",
      })

      await expect(
        admin.admin.template.category.delete({ id: category.id }),
      ).rejects.toMatchObject({ code: "CONFLICT" })
      await expect(
        admin.admin.template.family.delete({ id: family.id }),
      ).rejects.toMatchObject({ code: "CONFLICT" })
    })
  })

  it("rejects releases and families that point at nothing", async () => {
    await rolledBack(async (tx) => {
      const admin = caller("admin", tx).admin.template
      await expect(
        admin.release.create({
          codename: null,
          familyId: randomUUID(),
          isLts: false,
          version: "1",
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      await expect(
        admin.family.create({
          categoryId: randomUUID(),
          icon: null,
          name: "Ghost",
          slug: `ghost-${run}`,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" })
    })
  })

  it("serves uploads with long caching and a sandboxing CSP", async () => {
    const { GET } = await import("@/app/api/catalog/images/[id]/route")
    const params = (id: string) => ({ params: Promise.resolve({ id }) })
    const request = (headers?: HeadersInit) =>
      new Request("http://localhost/api/catalog/images/x", { headers })

    expect((await GET(request(), params("nope") as never)).status).toBe(404)
    expect((await GET(request(), params(randomUUID()) as never)).status).toBe(
      404,
    )

    // The route reads through its own connection, so this row is committed.
    const id = randomUUID()
    const bytes = Buffer.from(svg(`#${run.slice(0, 6)}`), "base64")
    await db.insert(catalogImageTable).values({
      contentType: "image/svg+xml",
      data: bytes,
      id,
      name: "route test",
      sha256: `route-test-${run}`,
      size: bytes.length,
    })
    try {
      const response = await GET(request(), params(id) as never)
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toBe("image/svg+xml")
      expect(response.headers.get("content-security-policy")).toContain(
        "sandbox",
      )
      expect(response.headers.get("x-content-type-options")).toBe("nosniff")
      expect(response.headers.get("cache-control")).toContain("immutable")
      expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes)

      const cached = await GET(
        request({ "if-none-match": `"route-test-${run}"` }),
        params(id) as never,
      )
      expect(cached.status).toBe(304)
    } finally {
      await db.delete(catalogImageTable).where(eq(catalogImageTable.id, id))
    }
  })
})
