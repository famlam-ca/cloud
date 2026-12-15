/**
 * `sshKey.list` against a real Postgres: which instances it reports per key.
 * Skipped unless TEST_DATABASE_URL points at a migrated database. Creates its
 * own organizations, users, instances and keys and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/ssh-keys/tests
 */
import { sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as SshKeyRouterModule from "@/modules/ssh-keys/api/routers/ssh-key"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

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

/**
 * - `owner`, `member`: built-in roles; both read every instance.
 * - `scoped`: no org role, may read SSH keys, and owns only `instanceA`.
 * - `outsider`: owner of the other organization.
 */
type Person = "member" | "outsider" | "owner" | "scoped"

describe.skipIf(!TEST_DATABASE_URL)("ssh keys against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `key-org-a-${run}`
  const orgB = `key-org-b-${run}`
  const userId = (person: Person) => `key-${person}-${run}`
  const memberId = (person: Person) => `m-${userId(person)}`
  const keyA = randomUUID()
  const keyB = randomUUID()
  const instanceA = randomUUID()
  const instanceA2 = randomUUID()
  const instanceGone = randomUUID()
  const instanceB = randomUUID()
  const hostA = `alpha-${run}`
  const hostA2 = `bravo-${run}`
  const base = 800000 + Math.floor(Math.random() * 90000) * 4

  let db: (typeof DbModule)["db"]
  let sshKeyRouter: (typeof SshKeyRouterModule)["sshKeyRouter"]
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

  const keys = (person: Person) =>
    createCallerFactory(sshKeyRouter)(context(person))

  async function hostnamesOf(person: Person, keyId: string) {
    const list = await keys(person).list()
    return list
      .find((key) => key.id === keyId)
      ?.instances.map((i) => i.hostname)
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
    hostname: string,
    organizationId: string,
    vmid: number,
    deleted = false,
  ) {
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status, deleted_at)
      values (${id}, ${hostname}, ${organizationId}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid},
        ${deleted ? "deleted" : "running"}, ${deleted ? sql`now()` : null})`)
  }

  async function makeKey(id: string, organizationId: string, owner: Person) {
    await db.execute(sql`
      insert into ssh_key (id, name, fingerprint, public_key, type, organization_id, user_id)
      values (${id}, ${`key-${id.slice(0, 8)}`}, ${`SHA256:${id}`},
        ${`ssh-ed25519 AAAA${id}`}, 'ed25519', ${organizationId}, ${userId(owner)})`)
  }

  async function attach(instanceId: string, sshKeyId: string) {
    await db.execute(
      sql`insert into instance_ssh_key (id, instance_id, ssh_key_id) values (${randomUUID()}, ${instanceId}, ${sshKeyId})`,
    )
  }

  async function withOverride(
    person: Person,
    permission: string,
    effect: "allow" | "deny",
    instanceId: string | null,
    body: () => Promise<void>,
  ) {
    const id = randomUUID()
    await db.execute(
      sql`insert into access_override (id, member_id, permission, effect, instance_id) values (${id}, ${memberId(person)}, ${permission}, ${effect}, ${instanceId})`,
    )
    try {
      await body()
    } finally {
      await db.execute(sql`delete from access_override where id = ${id}`)
    }
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ sshKeyRouter } = await import("@/modules/ssh-keys/api/routers/ssh-key"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
    )
    await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${`net-${run}`}, ${`net-${run}`}, '10.0.4.0', '10.0.4.1', 4004, '{1.1.1.1}')`)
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

    await makePerson("owner", orgA, "owner")
    await makePerson("member", orgA, "member")
    await makePerson("scoped", orgA, "none")
    await makePerson("outsider", orgB, "owner")

    await db.execute(
      sql`insert into access_override (id, member_id, permission, effect, instance_id) values (${randomUUID()}, ${memberId("scoped")}, 'sshKey:read', 'allow', null)`,
    )

    // Inserted out of order to check the list sorts by hostname.
    await makeInstance(instanceA2, hostA2, orgA, base + 1)
    await makeInstance(instanceA, hostA, orgA, base)
    await makeInstance(instanceGone, `gone-${run}`, orgA, base + 2, true)
    await makeInstance(instanceB, `other-${run}`, orgB, base + 3)

    await db.execute(
      sql`insert into access_binding (id, member_id, instance_id, role) values (${randomUUID()}, ${memberId("scoped")}, ${instanceA}, 'instance-owner')`,
    )

    await makeKey(keyA, orgA, "owner")
    await makeKey(keyB, orgB, "outsider")
    await attach(instanceA2, keyA)
    await attach(instanceA, keyA)
    await attach(instanceGone, keyA)
    await attach(instanceB, keyB)
  })

  afterAll(async () => {
    if (!db) return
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

  it("lists the live instances a key is on, sorted by hostname", async () => {
    const list = await keys("owner").list()
    const key = list.find((k) => k.id === keyA)

    expect(key?.instances).toEqual([
      { hostname: hostA, id: instanceA, status: "running" },
      { hostname: hostA2, id: instanceA2, status: "running" },
    ])
  })

  it("shows members every instance they can read", async () => {
    expect(await hostnamesOf("member", keyA)).toEqual([hostA, hostA2])
  })

  it("leaves out an instance the member is denied", async () => {
    await withOverride(
      "member",
      "instance:read",
      "deny",
      instanceA2,
      async () => {
        expect(await hostnamesOf("member", keyA)).toEqual([hostA])
      },
    )
  })

  it("leaves out every instance when instance:read is denied org-wide", async () => {
    await withOverride("member", "instance:read", "deny", null, async () => {
      expect(await hostnamesOf("member", keyA)).toEqual([])
    })
  })

  it("shows only bound instances to someone without org-wide read", async () => {
    expect(await hostnamesOf("scoped", keyA)).toEqual([hostA])
  })

  it("rejects callers denied sshKey:read", async () => {
    await withOverride("member", "sshKey:read", "deny", null, async () => {
      await expect(keys("member").list()).rejects.toMatchObject({
        code: "FORBIDDEN",
      })
    })
  })

  it("keeps organizations apart", async () => {
    const outsiderList = await keys("outsider").list()
    const ownerList = await keys("owner").list()

    expect(outsiderList.map((k) => k.id)).toEqual([keyB])
    expect(outsiderList[0]?.instances.map((i) => i.id)).toEqual([instanceB])
    expect(ownerList.some((k) => k.id === keyB)).toBe(false)
  })
})
