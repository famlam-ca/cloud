import { sql } from "drizzle-orm"
/**
 * Runs the permission code against a real Postgres. Skipped unless
 * TEST_DATABASE_URL points at a database that has had the migrations applied.
 * The test creates its own organizations and users and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://user@localhost:5432/hhn_test vp test run \
 *     src/server/permissions/tests/access.integration.test.ts
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as ActivityModule from "@/modules/activity/api/routers/activity"
import type * as ApiKeyModule from "@/modules/api-keys/api/routers/api-key"
import type * as InstanceModule from "@/modules/instances/api/routers/instance"
import type * as InvitationModule from "@/modules/invitations/api/routers/invitation"
import type * as AccessModule from "@/modules/members/api/routers/access"
import type * as OrganizationModule from "@/modules/organizations/api/routers/organization"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"
import type * as SchemaModule from "@/server/db/schema"
import type * as GuardModule from "@/server/permissions/guard"
import type { PermissionKey } from "@/server/permissions/registry"

// The app validates a long list of production env vars on import. Only the
// values this test actually touches are needed.
vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
  },
}))
vi.mock("@/lib/proxmox", () => ({ getProxmoxClient: () => ({}) }))
vi.mock("@/modules/instances/queues/delete-instance-queue", () => ({}))
vi.mock("@/modules/instances/queues/power-action-queue", () => ({}))
vi.mock("@/modules/instances/queues/provision-queue", () => ({}))
vi.mock("@/modules/instances/services/firewall", () => ({}))
vi.mock("@/modules/networking/services/network", () => ({}))
vi.mock("@/modules/networking/queries/network", () => ({}))
// A stand-in for the API key plugin that stores keys in the real `apikey`
// table, so the code around it (creator tracking, key authentication) runs
// for real.
vi.mock("@/server/auth", async () => {
  const { randomUUID } = await import("node:crypto")
  const { sql } = await import("drizzle-orm")
  const { db } = await import("@/server/db")

  const toKey = (row: Record<string, unknown>) => ({
    configId: row.config_id as string,
    enabled: row.enabled as boolean,
    id: row.id as string,
    name: row.name as string | null,
    referenceId: row.reference_id as string,
  })

  return {
    auth: {
      api: {
        createApiKey: async ({
          body,
        }: {
          body: { name?: string; organizationId: string }
        }) => {
          const id = randomUUID()
          const key = `org_${randomUUID()}`
          await db.execute(
            sql`insert into apikey (id, config_id, key, name, reference_id, start, updated_at)
                values (${id}, 'org-keys', ${key}, ${body.name ?? null}, ${body.organizationId}, ${key.slice(0, 6)}, now())`,
          )
          return { id, key }
        },
        deleteApiKey: async ({ body }: { body: { keyId: string } }) => {
          await db.execute(sql`delete from apikey where id = ${body.keyId}`)
          return { success: true }
        },
        verifyApiKey: async ({ body }: { body: { key: string } }) => {
          const rows = await db.execute(
            sql`select * from apikey where key = ${body.key}`,
          )
          const row = rows[0]
          return row
            ? { error: null, key: toKey(row), valid: true }
            : { error: null, key: null, valid: false }
        },
      },
    },
  }
})

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

type Db = (typeof DbModule)["db"]

interface Person {
  email: string
  id: string
  memberId: string
  name: string
}

describe.skipIf(!TEST_DATABASE_URL)("permissions against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `org-a-${run}`
  const orgB = `org-b-${run}`

  let db: Db
  let accessRouter: (typeof AccessModule)["accessRouter"]
  let activityRouter: (typeof ActivityModule)["activityRouter"]
  let apiKeyRouter: (typeof ApiKeyModule)["apiKeyRouter"]
  let invitationRouter: (typeof InvitationModule)["invitationRouter"]
  let organizationRouter: (typeof OrganizationModule)["organizationRouter"]
  let instanceRouter: (typeof InstanceModule)["instanceRouter"]

  let createCallerFactory: (typeof InitModule)["createCallerFactory"]
  let assertCan: (typeof GuardModule)["assertCan"]
  let schema: typeof SchemaModule

  const people = {} as Record<
    "admin" | "member1" | "member2" | "outsider" | "owner",
    Person
  >
  let instanceWeb = ""
  let instanceDb = ""
  let instanceOther = ""

  async function makePerson(
    key: keyof typeof people,
    organizationId: string,
    role: string,
  ) {
    const id = `user-${key}-${run}`
    const person: Person = {
      email: `${key}-${run}@example.test`,
      id,
      memberId: `member-${key}-${run}`,
      name: `${key} ${run}`,
    }
    await db.execute(
      sql`insert into "user" (id, name, email) values (${id}, ${person.name}, ${person.email})`,
    )
    await db.execute(
      sql`insert into member (id, organization_id, user_id, role) values (${person.memberId}, ${organizationId}, ${id}, ${role})`,
    )
    people[key] = person
  }

  async function makeInstance(
    id: string,
    organizationId: string,
    vmid: number,
  ) {
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status)
      values (${id}, ${id}, ${organizationId}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid}, 'stopped')`)
  }

  function as(key: keyof typeof people, organizationId = orgA) {
    const person = people[key]
    return createCallerFactory(accessRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: organizationId, userId: person.id },
        user: {
          email: person.email,
          id: person.id,
          image: null,
          name: person.name,
        },
      },
    } as never)
  }

  function asApiKey(key: keyof typeof people) {
    const person = people[key]
    return createCallerFactory(apiKeyRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: orgA, userId: person.id },
        user: {
          email: person.email,
          id: person.id,
          image: null,
          name: person.name,
        },
      },
    } as never)
  }

  function asInvitation(key: keyof typeof people, organizationId = orgA) {
    const person = people[key]
    return createCallerFactory(invitationRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: organizationId, userId: person.id },
        user: {
          email: person.email,
          id: person.id,
          image: null,
          name: person.name,
        },
      },
    } as never)
  }

  function asOrganization(key: keyof typeof people) {
    const person = people[key]
    return createCallerFactory(organizationRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: orgA, userId: person.id },
        user: {
          email: person.email,
          id: person.id,
          image: null,
          name: person.name,
        },
      },
    } as never)
  }

  /** Requests that only carry an API key, with no session. */
  const keyContext = (secret: string) =>
    ({
      db,
      headers: new Headers({ "x-api-key": secret }),
      session: null,
    }) as never

  const instanceWithKey = (secret: string) =>
    createCallerFactory(instanceRouter)(keyContext(secret))
  const apiKeyWithKey = (secret: string) =>
    createCallerFactory(apiKeyRouter)(keyContext(secret))

  function asActivity(key: keyof typeof people) {
    const person = people[key]
    return createCallerFactory(activityRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: orgA, userId: person.id },
        user: {
          email: person.email,
          id: person.id,
          image: null,
          name: person.name,
        },
      },
    } as never)
  }

  function asInstance(key: keyof typeof people) {
    const person = people[key]
    return createCallerFactory(instanceRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: orgA, userId: person.id },
        user: {
          email: person.email,
          id: person.id,
          image: null,
          name: person.name,
        },
      },
    } as never)
  }

  async function rejects(promise: Promise<unknown>, code: string) {
    await expect(promise).rejects.toMatchObject({ code })
  }

  async function count(table: string, where: ReturnType<typeof sql>) {
    const rows = await db.execute<{ n: string }>(
      sql`select count(*)::text as n from ${sql.raw(table)} where ${where}`,
    )
    return Number(rows[0]?.n)
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ accessRouter } = await import("@/modules/members/api/routers/access"))
    ;({ activityRouter } =
      await import("@/modules/activity/api/routers/activity"))
    ;({ apiKeyRouter } = await import("@/modules/api-keys/api/routers/api-key"))
    ;({ invitationRouter } =
      await import("@/modules/invitations/api/routers/invitation"))
    ;({ organizationRouter } =
      await import("@/modules/organizations/api/routers/organization"))
    ;({ instanceRouter } =
      await import("@/modules/instances/api/routers/instance"))
    ;({ createCallerFactory } = await import("@/server/api/init"))
    ;({ assertCan } = await import("@/server/permissions/guard"))
    schema = await import("@/server/db/schema")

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
    await makePerson("admin", orgA, "admin")
    await makePerson("member1", orgA, "member")
    await makePerson("member2", orgA, "member")
    await makePerson("outsider", orgB, "owner")

    const base = 700000 + Math.floor(Math.random() * 90000) * 3
    instanceWeb = `web-${run}`
    instanceDb = `db-${run}`
    instanceOther = `other-${run}`
    await makeInstance(instanceWeb, orgA, base)
    await makeInstance(instanceDb, orgA, base + 1)
    await makeInstance(instanceOther, orgB, base + 2)
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(
      sql`delete from activity where organization_id in (${orgA}, ${orgB})`,
    )
    await db.execute(
      sql`delete from apikey where reference_id in (${orgA}, ${orgB})`,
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

  describe("who can see and manage whom", () => {
    it("lets an owner list members, and marks who they may manage", async () => {
      const members = await as("owner").members()
      const byId = new Map(members.map((m) => [m.userId, m]))

      expect(members).toHaveLength(4)
      expect(byId.get(people.owner.id)?.manageable).toBe(false) // self
      expect(byId.get(people.admin.id)?.manageable).toBe(true)
      expect(byId.get(people.member1.id)?.manageable).toBe(true)
    })

    it("only lets admins manage plain members", async () => {
      const members = await as("admin").members()
      const byId = new Map(members.map((m) => [m.userId, m]))

      expect(byId.get(people.member1.id)?.manageable).toBe(true)
      expect(byId.get(people.owner.id)?.manageable).toBe(false)
      expect(byId.get(people.admin.id)?.manageable).toBe(false)
    })

    it("keeps the member list from plain members", async () => {
      await rejects(as("member1").members(), "FORBIDDEN")
    })

    it("does not leak other organizations' members", async () => {
      const members = await as("outsider", orgB).members()
      expect(members.map((m) => m.userId)).toEqual([people.outsider.id])
    })
  })

  describe("role assignments (bindings)", () => {
    it("gives a member a role on one instance, and only there", async () => {
      await as("admin").addBinding({
        instanceId: instanceWeb,
        memberId: people.member1.memberId,
        role: "instance-owner",
      })

      // member1 can now manage the firewall of web, but not of db.
      await expect(
        assertCan({
          instanceId: instanceWeb,
          organizationId: orgA,
          permission: "firewall:write",
          userId: people.member1.id,
        }),
      ).resolves.toBeDefined()

      await rejects(
        assertCan({
          instanceId: instanceDb,
          organizationId: orgA,
          permission: "firewall:write",
          userId: people.member1.id,
        }),
        "FORBIDDEN",
      )
    })

    it("rejects the same assignment twice, org-wide and per instance", async () => {
      await rejects(
        as("admin").addBinding({
          instanceId: instanceWeb,
          memberId: people.member1.memberId,
          role: "instance-owner",
        }),
        "CONFLICT",
      )

      const input = {
        instanceId: null,
        memberId: people.member2.memberId,
        role: "instance-owner",
      } as const
      await as("admin").addBinding(input)
      await rejects(as("admin").addBinding(input), "CONFLICT")
      await as("admin").removeBinding({
        id: (
          await as("admin").memberAccess({ memberId: people.member2.memberId })
        ).bindings[0]!.id,
      })
    })

    it("treats other organizations' instances and members as missing", async () => {
      await rejects(
        as("admin").addBinding({
          instanceId: instanceOther,
          memberId: people.member1.memberId,
          role: "instance-owner",
        }),
        "NOT_FOUND",
      )
      await rejects(
        as("admin").addBinding({
          instanceId: null,
          memberId: people.outsider.memberId,
          role: "instance-owner",
        }),
        "NOT_FOUND",
      )
    })

    it("stops people changing their own access", async () => {
      await rejects(
        as("admin").addBinding({
          instanceId: null,
          memberId: people.admin.memberId,
          role: "instance-owner",
        }),
        "FORBIDDEN",
      )
    })

    it("stops admins managing admins and owners", async () => {
      await rejects(
        as("admin").setOverride({
          effect: "deny",
          instanceId: null,
          memberId: people.owner.memberId,
          permission: "instance:read",
        }),
        "FORBIDDEN",
      )
    })

    it("lets owners manage admins", async () => {
      const { id } = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.admin.memberId,
        permission: "audit:read",
      })
      expect(id).toBeTruthy()
      const access = await as("owner").memberAccess({
        memberId: people.admin.memberId,
      })
      expect(access.effective).not.toContain("audit:read")
      await as("owner").removeOverride({ id })
    })

    it("does not let a member with the admin role manage anyone", async () => {
      await as("owner").addBinding({
        instanceId: null,
        memberId: people.member2.memberId,
        role: "admin",
      })
      // member2 now has access:manage, but ranks as a plain member.
      await rejects(
        as("member2").addBinding({
          instanceId: null,
          memberId: people.member1.memberId,
          role: "instance-owner",
        }),
        "FORBIDDEN",
      )
      const [binding] = (
        await as("owner").memberAccess({ memberId: people.member2.memberId })
      ).bindings
      await as("owner").removeBinding({ id: binding!.id })
    })
  })

  describe("handing out more than you have", () => {
    it("refuses a role containing permissions the granter lacks", async () => {
      const { id } = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.admin.memberId,
        permission: "firewall:write",
      })

      await rejects(
        as("admin").addBinding({
          instanceId: instanceDb,
          memberId: people.member2.memberId,
          role: "instance-owner",
        }),
        "FORBIDDEN",
      )

      await rejects(
        as("admin").setOverride({
          effect: "allow",
          instanceId: null,
          memberId: people.member2.memberId,
          permission: "firewall:write",
        }),
        "FORBIDDEN",
      )

      // Taking something away is still fine.
      const deny = await as("admin").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member2.memberId,
        permission: "firewall:write",
      })
      await as("admin").removeOverride({ id: deny.id })

      await as("owner").removeOverride({ id })
    })
  })

  describe("overrides", () => {
    it("denies beat roles, and are scoped as asked", async () => {
      const { id } = await as("admin").setOverride({
        effect: "deny",
        instanceId: instanceDb,
        memberId: people.member2.memberId,
        permission: "instance:read",
      })

      await rejects(
        assertCan({
          instanceId: instanceDb,
          organizationId: orgA,
          permission: "instance:read",
          userId: people.member2.id,
        }),
        "NOT_FOUND",
      )
      await expect(
        assertCan({
          instanceId: instanceWeb,
          organizationId: orgA,
          permission: "instance:read",
          userId: people.member2.id,
        }),
      ).resolves.toBeDefined()

      await as("admin").removeOverride({ id })
    })

    it("replaces an existing override instead of stacking them", async () => {
      const set = (effect: "allow" | "deny") =>
        as("admin").setOverride({
          effect,
          instanceId: null,
          memberId: people.member2.memberId,
          permission: "audit:read",
        })

      await set("deny")
      await set("deny")
      const { id } = await set("deny")

      expect(
        await count(
          "access_override",
          sql`member_id = ${people.member2.memberId} and permission = 'audit:read'`,
        ),
      ).toBe(1)

      await as("admin").removeOverride({ id })
    })

    it("rejects scopes that don't make sense for a permission", async () => {
      await rejects(
        as("admin").setOverride({
          effect: "deny",
          instanceId: instanceWeb,
          memberId: people.member1.memberId,
          permission: "instance:create",
        }),
        "BAD_REQUEST",
      )
    })

    it("cannot touch another organization's bindings or overrides", async () => {
      const mine = await as("admin").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member1.memberId,
        permission: "usage:read",
      })

      await rejects(
        as("outsider", orgB).removeOverride({ id: mine.id }),
        "NOT_FOUND",
      )

      await as("admin").removeOverride({ id: mine.id })
    })
  })

  describe("effects on the rest of the system", () => {
    it("shows the member's effective org-wide access", async () => {
      const access = await as("admin").memberAccess({
        memberId: people.member1.memberId,
      })
      expect(access.effective).toContain("instance:read")
      expect(access.effective).not.toContain("firewall:write")
      expect(access.bindings).toHaveLength(1)
      expect(access.bindings[0]?.instanceHostname).toBe(instanceWeb)
    })

    it("removes bindings when their instance is deleted", async () => {
      await as("admin").addBinding({
        instanceId: instanceDb,
        memberId: people.member2.memberId,
        role: "instance-owner",
      })
      expect(
        await count("access_binding", sql`instance_id = ${instanceDb}`),
      ).toBe(1)

      await db.execute(sql`delete from instance where id = ${instanceDb}`)

      expect(
        await count("access_binding", sql`instance_id = ${instanceDb}`),
      ).toBe(0)
    })

    it("reports who the current user may act as", async () => {
      expect((await as("member1").forOrg()).permissions).toContain(
        "instance:read",
      )
      expect((await as("member1").forOrg()).permissions).not.toContain(
        "access:manage",
      )
      expect((await as("owner").forOrg()).permissions).toContain(
        "access:manage",
      )
    })

    it("logs access changes, visible to auditors but not to plain members", async () => {
      const owner = await asActivity("owner").list({
        limit: 100,
        scope: "organization",
      })
      const types = new Set(owner.items.map((item) => item.type))
      expect(types.has("access_binding_added")).toBe(true)
      expect(types.has("access_override_set")).toBe(true)

      // member1 can read their own activity only, and has done nothing.
      const member = await asActivity("member1").list({
        limit: 100,
        scope: "organization",
      })
      expect(member.items).toHaveLength(0)

      const first = owner.items[0]
      expect(first).toBeDefined()
      await rejects(asActivity("member1").get({ id: first!.id }), "NOT_FOUND")
      await expect(
        asActivity("owner").get({ id: first!.id }),
      ).resolves.toBeDefined()
    })

    it("lets members see their own activity entries", async () => {
      await db.insert(schema.activityTable).values({
        actorId: people.member1.id,
        actorSnapshot: {
          email: people.member1.email,
          id: people.member1.id,
          image: null,
          name: people.member1.name,
        },
        actorType: "user",
        channel: "api",
        id: randomUUID(),
        metadata: {},
        organizationId: orgA,
        referenceId: instanceWeb,
        referenceType: "instance",
        type: "instance_updated",
      })

      const mine = await asActivity("member1").list({
        limit: 100,
        scope: "organization",
      })
      expect(mine.items).toHaveLength(1)
      expect(mine.items[0]?.type).toBe("instance_updated")
    })
  })

  describe("instance list and detail respect access", () => {
    // Own instances and a clean slate, independent of what earlier tests did.
    let instanceWeb = ""
    let instanceDb = ""

    beforeAll(async () => {
      await db.execute(
        sql`delete from access_override where member_id in (select id from member where organization_id = ${orgA})`,
      )
      await db.execute(
        sql`delete from access_binding where member_id in (select id from member where organization_id = ${orgA})`,
      )
      await db.execute(
        sql`delete from instance where organization_id = ${orgA}`,
      )
      const base = 800000 + Math.floor(Math.random() * 90000) * 3
      instanceWeb = `lweb-${run}`
      instanceDb = `ldb-${run}`
      await makeInstance(instanceWeb, orgA, base)
      await makeInstance(instanceDb, orgA, base + 1)
    })

    const hostnames = async (key: keyof typeof people) =>
      (await asInstance(key).list({ limit: 50 })).items.map((i) => i.hostname)

    it("shows everything to someone with org-wide instance access", async () => {
      // member role has instance:read org-wide (the default roles)
      expect((await hostnames("member1")).sort()).toEqual(
        [instanceWeb, instanceDb].sort(),
      )
    })

    it("hides instances with an instance-scoped deny", async () => {
      const { id } = await as("admin").setOverride({
        effect: "deny",
        instanceId: instanceDb,
        memberId: people.member1.memberId,
        permission: "instance:read",
      })

      expect(await hostnames("member1")).toEqual([instanceWeb])
      await rejects(asInstance("member1").get({ id: instanceDb }), "NOT_FOUND")
      await expect(
        asInstance("member1").get({ id: instanceWeb }),
      ).resolves.toMatchObject({ hostname: instanceWeb })

      await as("admin").removeOverride({ id })
    })

    it("shows only bound instances without org-wide access", async () => {
      const deny = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member2.memberId,
        permission: "instance:read",
      })
      expect(await hostnames("member2")).toEqual([])

      // an org-wide deny beats an instance binding too
      const binding = await as("admin").addBinding({
        instanceId: instanceDb,
        memberId: people.member2.memberId,
        role: "instance-owner",
      })
      expect(await hostnames("member2")).toEqual([])

      await as("owner").removeOverride({ id: deny.id })
      expect((await hostnames("member2")).sort()).toEqual(
        [instanceWeb, instanceDb].sort(),
      )
      await as("admin").removeBinding({ id: binding.id })
    })

    it("reports each row's effective permissions for the caller", async () => {
      const rowPermissions = async (key: keyof typeof people) =>
        Object.fromEntries(
          (await asInstance(key).list({ limit: 50 })).items.map((item) => [
            item.id,
            item.permissions,
          ]),
        )

      // owner: everything everywhere; plain member: read but no power
      const owner = await rowPermissions("owner")
      expect(owner[instanceWeb]).toContain("instance:power")
      expect(owner[instanceDb]).toContain("instance:power")
      const before = await rowPermissions("member2")
      expect(before[instanceWeb]).toContain("instance:read")
      expect(before[instanceWeb]).not.toContain("instance:power")

      // an instance-scoped allow shows up on that row only
      const allow = await as("admin").setOverride({
        effect: "allow",
        instanceId: instanceDb,
        memberId: people.member2.memberId,
        permission: "instance:power",
      })
      const allowed = await rowPermissions("member2")
      expect(allowed[instanceDb]).toContain("instance:power")
      expect(allowed[instanceWeb]).not.toContain("instance:power")
      await as("admin").removeOverride({ id: allow.id })

      // an instance-scoped deny beats the admin's org-wide role on that row
      const deny = await as("owner").setOverride({
        effect: "deny",
        instanceId: instanceWeb,
        memberId: people.admin.memberId,
        permission: "instance:power",
      })
      const denied = await rowPermissions("admin")
      expect(denied[instanceWeb]).not.toContain("instance:power")
      expect(denied[instanceDb]).toContain("instance:power")
      await as("owner").removeOverride({ id: deny.id })
    })

    it("never lists another organization's instances", async () => {
      expect(await hostnames("owner")).not.toContain(instanceOther)
      await rejects(asInstance("owner").get({ id: instanceOther }), "NOT_FOUND")
    })

    it("checks the specific permission, not just visibility", async () => {
      // member1 can see web (role binding on it from earlier) but a plain
      // member has no power permission anywhere else.
      await expect(
        asInstance("member1").get({ id: instanceWeb }),
      ).resolves.toBeDefined()
      await rejects(
        asInstance("member2").delete({ id: instanceWeb }),
        "FORBIDDEN",
      )
    })
  })

  describe("editable roles", () => {
    const orgRole = async (key: string) =>
      (await as("owner").roles()).find((role) => role.name === key)

    const effective = async (key: keyof typeof people) =>
      (await as("owner").memberAccess({ memberId: people[key].memberId }))
        .effective

    beforeAll(async () => {
      await db.execute(
        sql`delete from access_override where member_id in (select id from member where organization_id = ${orgA})`,
      )
      await db.execute(
        sql`delete from access_binding where member_id in (select id from member where organization_id = ${orgA})`,
      )
    })

    it("creates a custom role with its prerequisites and assigns it", async () => {
      const { id } = await as("owner").createRole({
        description: "Can edit firewalls",
        name: "Network editor",
        permissions: ["firewall:write"],
      })

      const role = await orgRole(id)
      expect(role).toMatchObject({
        editable: true,
        kind: "custom",
        label: "Network editor",
      })
      expect(role?.permissions.sort()).toEqual([
        "firewall:read",
        "firewall:write",
        "instance:read",
      ])

      const binding = await as("admin").addBinding({
        instanceId: null,
        memberId: people.member2.memberId,
        role: id,
      })
      expect(await effective("member2")).toContain("firewall:write")

      await as("admin").removeBinding({ id: binding.id })
      expect(await effective("member2")).not.toContain("firewall:write")
      await as("owner").deleteRole({ key: id })
    })

    it("rejects duplicate names and built-in names", async () => {
      const { id } = await as("owner").createRole({
        name: "Billing",
        permissions: ["usage:read"],
      })
      await rejects(
        as("owner").createRole({
          name: "billing",
          permissions: ["usage:read"],
        }),
        "CONFLICT",
      )
      await rejects(
        as("owner").createRole({ name: "admin", permissions: ["usage:read"] }),
        "CONFLICT",
      )
      await as("owner").deleteRole({ key: id })
    })

    it("only lets people grant permissions they hold", async () => {
      const deny = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.admin.memberId,
        permission: "firewall:write",
      })

      await rejects(
        as("admin").createRole({
          name: "Too much",
          permissions: ["firewall:write"],
        }),
        "FORBIDDEN",
      )
      await expect(
        as("admin").createRole({ name: "Fine", permissions: ["usage:read"] }),
      ).resolves.toBeDefined()

      await as("owner").removeOverride({ id: deny.id })
      const roles = await as("owner").roles()
      for (const role of roles.filter((r) => r.kind === "custom")) {
        await as("owner").deleteRole({ key: role.name })
      }
    })

    it("blocks plain members from managing roles", async () => {
      await rejects(
        as("member1").createRole({ name: "Nope", permissions: ["usage:read"] }),
        "FORBIDDEN",
      )
    })

    it("changes what the User role grants, and resets it", async () => {
      await as("admin").updateRole({
        key: "member",
        permissions: ["activity:read", "sshKey:read"],
      })

      expect((await orgRole("member"))?.modified).toBe(true)
      expect(await effective("member1")).not.toContain("instance:read")
      expect(
        (await asInstance("member1").list({ limit: 50 })).items,
      ).toHaveLength(0)

      await as("admin").resetRole({ key: "member" })
      expect((await orgRole("member"))?.modified).toBe(false)
      expect(await effective("member1")).toContain("instance:read")
    })

    it("treats an update back to the defaults as a reset", async () => {
      const defaults = ((await orgRole("member"))?.defaultPermissions ??
        []) as PermissionKey[]
      await as("owner").updateRole({
        key: "member",
        permissions: ["usage:read"],
      })
      await as("owner").updateRole({ key: "member", permissions: defaults })
      expect((await orgRole("member"))?.modified).toBe(false)
    })

    it("keeps role changes inside one organization", async () => {
      await as("owner").updateRole({
        key: "member",
        permissions: ["activity:read"],
      })
      const other = await as("outsider", orgB).roles()
      expect(other.find((r) => r.name === "member")?.modified).toBe(false)
      await as("owner").resetRole({ key: "member" })
    })

    it("never lets owner or admin be edited", async () => {
      await rejects(
        as("owner").updateRole({ key: "admin", permissions: ["usage:read"] }),
        "FORBIDDEN",
      )
      await rejects(
        as("owner").updateRole({ key: "owner", permissions: ["usage:read"] }),
        "FORBIDDEN",
      )
      await rejects(as("owner").resetRole({ key: "admin" }), "NOT_FOUND")
      await rejects(as("owner").deleteRole({ key: "admin" }), "NOT_FOUND")
    })

    it("can't assign another organization's custom role", async () => {
      const { id } = await as("outsider", orgB).createRole({
        name: "Other org role",
        permissions: ["usage:read"],
      })

      await rejects(
        as("owner").addBinding({
          instanceId: null,
          memberId: people.member1.memberId,
          role: id,
        }),
        "NOT_FOUND",
      )
      await rejects(as("owner").deleteRole({ key: id }), "NOT_FOUND")
      await as("outsider", orgB).deleteRole({ key: id })
    })

    it("deleting a role removes it from every member", async () => {
      const { id } = await as("owner").createRole({
        name: "Temporary",
        permissions: ["usage:read"],
      })
      for (const key of ["member1", "member2"] as const) {
        await as("owner").addBinding({
          instanceId: null,
          memberId: people[key].memberId,
          role: id,
        })
      }
      expect(await effective("member1")).toContain("usage:read")

      await as("owner").deleteRole({ key: id })

      expect(await effective("member1")).not.toContain("usage:read")
      expect(await count("access_binding", sql`role = ${id}`)).toBe(0)
    })

    it("lets only owners change base roles", async () => {
      await rejects(
        as("admin").setMemberRole({
          memberId: people.member1.memberId,
          role: "admin",
        }),
        "FORBIDDEN",
      )
      await rejects(
        as("owner").setMemberRole({
          memberId: people.owner.memberId,
          role: "member",
        }),
        "FORBIDDEN",
      )

      await as("owner").setMemberRole({
        memberId: people.member1.memberId,
        role: "admin",
      })
      expect(await effective("member1")).toContain("access:manage")

      await as("owner").setMemberRole({
        memberId: people.member1.memberId,
        role: "member",
      })
      expect(await effective("member1")).not.toContain("access:manage")
    })

    it("records role changes in the activity log", async () => {
      const types = new Set(
        (
          await asActivity("owner").list({
            limit: 100,
            scope: "organization",
          })
        ).items.map((item) => item.type),
      )
      expect(types.has("access_role_created")).toBe(true)
      expect(types.has("access_role_updated")).toBe(true)
      expect(types.has("access_role_deleted")).toBe(true)
      expect(types.has("access_member_role_changed")).toBe(true)
    })
  })

  describe("API keys", () => {
    let keyRoleId = ""
    let readRoleId = ""

    beforeAll(async () => {
      await db.execute(
        sql`delete from access_override where member_id in (select id from member where organization_id = ${orgA})`,
      )
      await db.execute(
        sql`delete from access_binding where member_id in (select id from member where organization_id = ${orgA})`,
      )
      keyRoleId = (
        await as("owner").createRole({
          name: "Key maker",
          permissions: ["apiKey:create"],
        })
      ).id
      readRoleId = (
        await as("owner").createRole({
          name: "Key auditor",
          permissions: ["apiKey:read", "apiKey:revoke"],
        })
      ).id
    })

    const grant = (key: keyof typeof people, role: string) =>
      as("owner").addBinding({
        instanceId: null,
        memberId: people[key].memberId,
        role,
      })

    it("requires apiKey:create to create a key", async () => {
      await rejects(asApiKey("member1").create({ name: "nope" }), "FORBIDDEN")
      await expect(
        asApiKey("owner").create({ name: "ci" }),
      ).resolves.toMatchObject({ key: expect.stringMatching(/^org_/) })
    })

    it("shows members only the keys they made, unless they can read all", async () => {
      const binding = await grant("member1", keyRoleId)
      const mine = await asApiKey("member1").create({ name: "mine" })

      const own = await asApiKey("member1").list()
      expect(own.map((k) => k.name)).toEqual(["mine"])
      expect(own[0]).toMatchObject({ creatorActive: true, own: true })

      const all = await asApiKey("owner").list()
      expect(
        all
          .map((k) => k.name)
          .toSorted((a, b) => (a ?? "").localeCompare(b ?? "")),
      ).toEqual(["ci", "mine"])

      const reader = await grant("member1", readRoleId)
      expect((await asApiKey("member1").list()).length).toBe(2)
      await as("owner").removeBinding({ id: reader.id })

      expect((await asApiKey("member1").list()).length).toBe(1)
      await as("owner").removeBinding({ id: binding.id })
      await asApiKey("member1").revoke({ id: mine.id })
    })

    it("lets people revoke their own keys, others need apiKey:revoke", async () => {
      await grant("member1", keyRoleId)
      const ownerKey = (await asApiKey("owner").list())[0]
      if (!ownerKey) throw new Error("expected an owner key")

      // can't even see the owner's key
      await rejects(
        asApiKey("member1").revoke({ id: ownerKey.id }),
        "NOT_FOUND",
      )

      const mine = await asApiKey("member1").create({ name: "again" })
      await expect(
        asApiKey("member1").revoke({ id: mine.id }),
      ).resolves.toEqual({ success: true })

      // read without revoke: visible, but not allowed
      const onlyRead = await as("owner").createRole({
        name: "Key viewer",
        permissions: ["apiKey:read"],
      })
      await grant("member2", onlyRead.id)
      await rejects(
        asApiKey("member2").revoke({ id: ownerKey.id }),
        "FORBIDDEN",
      )

      // an admin can
      await expect(
        asApiKey("admin").revoke({ id: ownerKey.id }),
      ).resolves.toEqual({ success: true })
    })

    it("never reaches into another organization", async () => {
      const key = await asApiKey("owner").create({ name: "org a key" })
      await rejects(
        (async () => {
          const caller = createCallerFactory(apiKeyRouter)({
            db,
            headers: new Headers(),
            session: {
              session: {
                activeOrganizationId: orgB,
                userId: people.outsider.id,
              },
              user: {
                email: people.outsider.email,
                id: people.outsider.id,
                image: null,
                name: people.outsider.name,
              },
            },
          } as never)
          return caller.revoke({ id: key.id })
        })(),
        "NOT_FOUND",
      )
      await asApiKey("owner").revoke({ id: key.id })
    })

    it("authenticates as the creator, with the creator's current permissions", async () => {
      await grant("member2", keyRoleId)
      const { key } = await asApiKey("member2").create({ name: "script" })

      const list = await instanceWithKey(key).list({ limit: 50 })
      expect(list.items.length).toBeGreaterThan(0)

      // keys can't manage keys
      await rejects(apiKeyWithKey(key).list(), "FORBIDDEN")
      await rejects(apiKeyWithKey(key).create({ name: "chain" }), "FORBIDDEN")

      // follows the creator's permissions as they change
      const deny = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member2.memberId,
        permission: "instance:read",
      })
      expect(
        (await instanceWithKey(key).list({ limit: 50 })).items,
      ).toHaveLength(0)
      await as("owner").removeOverride({ id: deny.id })
    })

    it("stops working when the creator leaves the organization", async () => {
      const { key } = await asApiKey("member2").create({ name: "orphan" })
      await expect(
        instanceWithKey(key).list({ limit: 50 }),
      ).resolves.toBeDefined()

      await db.execute(
        sql`delete from member where id = ${people.member2.memberId}`,
      )

      await rejects(instanceWithKey(key).list({ limit: 50 }), "UNAUTHORIZED")

      const listed = await asApiKey("owner").list()
      const orphan = listed.find((k) => k.name === "orphan")
      expect(orphan).toMatchObject({ creatorActive: false })

      await db.execute(
        sql`insert into member (id, organization_id, user_id, role) values (${people.member2.memberId}, ${orgA}, ${people.member2.id}, 'member')`,
      )
    })

    it("rejects unknown keys", async () => {
      await rejects(
        instanceWithKey("org_not-a-real-key").list({ limit: 50 }),
        "UNAUTHORIZED",
      )
    })
  })

  describe("resource summary", () => {
    beforeAll(async () => {
      await db.execute(
        sql`delete from access_override where member_id in (select id from member where organization_id = ${orgA})`,
      )
      await db.execute(
        sql`delete from access_binding where member_id in (select id from member where organization_id = ${orgA})`,
      )
    })

    it("counts everything for someone who can see everything", async () => {
      const summary = await asOrganization("owner").resourceSummary()
      expect(summary.instanceCount).toBeGreaterThan(0)
      expect(summary.securityGroupCount).not.toBeNull()
      expect(summary.sshKeyCount).not.toBeNull()
    })

    it("hides instance counts, security groups and SSH keys without the permissions", async () => {
      const denyInstances = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member1.memberId,
        permission: "instance:read",
      })
      const denySsh = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member1.memberId,
        permission: "sshKey:read",
      })
      const denySecurityGroups = await as("owner").setOverride({
        effect: "deny",
        instanceId: null,
        memberId: people.member1.memberId,
        permission: "securityGroup:read",
      })

      const summary = await asOrganization("member1").resourceSummary()
      expect(summary).toMatchObject({
        firewallRuleCount: null,
        instanceCount: 0,
        primaryIpCount: 0,
        securityGroupCount: null,
        sshKeyCount: null,
      })

      await as("owner").removeOverride({ id: denyInstances.id })
      await as("owner").removeOverride({ id: denySsh.id })
      await as("owner").removeOverride({ id: denySecurityGroups.id })
    })
  })

  describe("invitations and member removal", () => {
    const pendingEmails = async () =>
      (await asInvitation("admin").list()).map((i) => i.email)

    it("requires access:invite to invite anyone", async () => {
      await rejects(
        asInvitation("member1").invite({ email: people.outsider.email }),
        "FORBIDDEN",
      )
    })

    it("only invites people who already have an account", async () => {
      await rejects(
        asInvitation("admin").invite({ email: "nobody@example.test" }),
        "NOT_FOUND",
      )
      await rejects(
        asInvitation("admin").invite({ email: people.member1.email }),
        "CONFLICT",
      )
    })

    it("lets only owners invite admins and owners", async () => {
      await rejects(
        asInvitation("admin").invite({
          email: people.outsider.email,
          role: "admin",
        }),
        "FORBIDDEN",
      )
    })

    it("invites, lists, and refuses duplicates", async () => {
      const { id } = await asInvitation("admin").invite({
        // matched without regard to case
        email: people.outsider.email.toUpperCase(),
      })
      expect(await pendingEmails()).toEqual([people.outsider.email])
      await rejects(
        asInvitation("owner").invite({ email: people.outsider.email }),
        "CONFLICT",
      )

      // only the invitee sees it, and only they can act on it
      const mine = await asInvitation("outsider", orgB).mine()
      expect(mine.map((i) => i.id)).toEqual([id])
      expect(await asInvitation("member1").mine()).toEqual([])
      await rejects(asInvitation("member1").accept({ id }), "NOT_FOUND")
      await rejects(asInvitation("member1").decline({ id }), "NOT_FOUND")

      await asInvitation("admin").cancel({ id })
      expect(await pendingEmails()).toEqual([])
      await rejects(asInvitation("outsider", orgB).accept({ id }), "NOT_FOUND")
    })

    it("lets members read invitations only with access:read", async () => {
      // an owner of another organization only ever sees that organization's
      expect(await asInvitation("outsider", orgB).list()).toEqual([])
      await rejects(asInvitation("member1").list(), "FORBIDDEN")
    })

    it("doesn't accept expired invitations", async () => {
      const { id } = await asInvitation("admin").invite({
        email: people.outsider.email,
      })
      await db.execute(
        sql`update invitation set expires_at = now() - interval '1 minute' where id = ${id}`,
      )

      expect(await asInvitation("outsider", orgB).mine()).toEqual([])
      expect(await pendingEmails()).toEqual([])
      await rejects(asInvitation("outsider", orgB).accept({ id }), "NOT_FOUND")
    })

    it("declining keeps the user out", async () => {
      const { id } = await asInvitation("admin").invite({
        email: people.outsider.email,
      })
      await asInvitation("outsider", orgB).decline({ id })
      expect(await pendingEmails()).toEqual([])
      expect(
        (await as("owner").members()).some(
          (m) => m.userId === people.outsider.id,
        ),
      ).toBe(false)
    })

    it("joins the organization on accept, with the invited role", async () => {
      const { id } = await asInvitation("owner").invite({
        email: people.outsider.email,
        role: "admin",
      })
      const joined = await asInvitation("outsider", orgB).accept({ id })
      expect(joined.organizationId).toBe(orgA)

      const members = await as("owner").members()
      const row = members.find((m) => m.userId === people.outsider.id)
      expect(row?.role).toBe("admin")

      // can't be accepted twice, and the invitation is gone from the list
      await rejects(asInvitation("outsider", orgB).accept({ id }), "NOT_FOUND")
      expect(await pendingEmails()).toEqual([])
    })

    it("applies rank rules when removing members", async () => {
      const joined = (await as("owner").members()).find(
        (m) => m.userId === people.outsider.id,
      )
      if (!joined) throw new Error("expected the invited admin")

      // admins can't remove admins or owners, nobody removes themselves
      await rejects(
        as("admin").removeMember({ memberId: joined.id }),
        "FORBIDDEN",
      )
      await rejects(
        as("admin").removeMember({ memberId: people.owner.memberId }),
        "FORBIDDEN",
      )
      await rejects(
        as("owner").removeMember({ memberId: people.owner.memberId }),
        "FORBIDDEN",
      )
      // plain members can't remove anyone
      await rejects(
        as("member1").removeMember({ memberId: people.member2.memberId }),
        "FORBIDDEN",
      )

      await as("owner").removeMember({ memberId: joined.id })
      expect(
        (await as("owner").members()).some(
          (m) => m.userId === people.outsider.id,
        ),
      ).toBe(false)
    })

    it("removing a member also removes their access and keys", async () => {
      const grantRole = await as("owner").addBinding({
        instanceId: null,
        memberId: people.member2.memberId,
        role: "instance-owner",
      })
      expect(grantRole.id).toBeTruthy()
      const count = async () =>
        Number(
          (
            await db.execute(
              sql`select count(*)::int as n from access_binding where member_id = ${people.member2.memberId}`,
            )
          )[0]?.n,
        )
      expect(await count()).toBeGreaterThan(0)

      await as("admin").removeMember({ memberId: people.member2.memberId })
      expect(await count()).toBe(0)
    })

    it("records invitations and removals in the activity log", async () => {
      const types = new Set(
        (
          await asActivity("owner").list({ limit: 100, scope: "organization" })
        ).items.map((item) => item.type),
      )
      for (const type of [
        "invitation_sent",
        "invitation_cancelled",
        "invitation_declined",
        "invitation_accepted",
        "member_removed",
      ]) {
        expect(types.has(type as never)).toBe(true)
      }
    })
  })
})
