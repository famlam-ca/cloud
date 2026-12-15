/**
 * The instance firewall rule procedures (`firewallRule.*`) against a real
 * Postgres, with the sync queue replaced by an in-memory fake. Skipped unless
 * TEST_DATABASE_URL points at a migrated database. Creates its own
 * organizations, users and instances and deletes them again.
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

import type * as FirewallRuleRouterModule from "@/modules/instances/api/routers/firewall-rule"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => ({
  /** Instance firewall sync jobs, by instance id. */
  instanceJobs: [] as string[],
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
vi.mock("@/modules/instances/queues/firewall-sync-queue", () => ({
  addFirewallSyncJob: async ({ instanceId }: { instanceId: string }) => {
    fake.instanceJobs.push(instanceId)
    return { jobId: `instance-job-${fake.instanceJobs.length}` }
  },
}))

type Person = "instanceOwner" | "member" | "outsider" | "owner"

describe.skipIf(!TEST_DATABASE_URL)("firewall rules against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `fr-org-a-${run}`
  const orgB = `fr-org-b-${run}`
  const userId = (person: Person) => `fr-${person}-${run}`
  const memberId = (person: Person) => `m-${userId(person)}`
  const instanceA = randomUUID()
  const instanceA2 = randomUUID()
  const instanceB = randomUUID()
  const base = 500000 + Math.floor(Math.random() * 90000) * 4

  let db: (typeof DbModule)["db"]
  let firewallRuleRouter: (typeof FirewallRuleRouterModule)["firewallRuleRouter"]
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

  const rules = (person: Person) =>
    createCallerFactory(firewallRuleRouter)(context(person))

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
    hostname: string,
    organizationId: string,
    vmid: number,
  ) {
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status)
      values (${id}, ${hostname}, ${organizationId}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid}, 'running')`)
  }

  async function withDeny(
    person: Person,
    permission: string,
    body: () => Promise<void>,
  ) {
    const id = randomUUID()
    await db.execute(
      sql`insert into access_override (id, member_id, permission, effect, instance_id) values (${id}, ${memberId(person)}, ${permission}, 'deny', null)`,
    )
    try {
      await body()
    } finally {
      await db.execute(sql`delete from access_override where id = ${id}`)
    }
  }

  async function storedRule(id: string) {
    return db.query.instanceFirewallRuleTable.findFirst({
      where: (r, { eq }) => eq(r.id, id),
    })
  }

  const https = {
    action: "ACCEPT",
    portRange: "443",
    protocol: "tcp",
    sourceType: "any",
  } as const

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ firewallRuleRouter } =
      await import("@/modules/instances/api/routers/firewall-rule"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
    )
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

    await makePerson("owner", orgA, "owner")
    await makePerson("member", orgA, "member")
    await makePerson("instanceOwner", orgA, "member")
    await makePerson("outsider", orgB, "owner")

    await makeInstance(instanceA, `fw-a-${run}`, orgA, base)
    await makeInstance(instanceA2, `fw-a2-${run}`, orgA, base + 1)
    await makeInstance(instanceB, `fw-b-${run}`, orgB, base + 2)

    await db.execute(
      sql`insert into access_binding (id, member_id, instance_id, role) values (${randomUUID()}, ${memberId("instanceOwner")}, ${instanceA}, 'instance-owner')`,
    )
  })

  beforeEach(async () => {
    fake.instanceJobs = []
    await db.execute(
      sql`delete from instance_firewall_rule where instance_id in (${instanceA}, ${instanceA2}, ${instanceB})`,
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

  it("appends new rules after the last one and queues a sync", async () => {
    const first = await rules("owner").create({
      ...https,
      instanceId: instanceA,
    })
    const second = await rules("owner").create({
      ...https,
      instanceId: instanceA,
      portRange: "80",
    })

    expect((await storedRule(first.id))?.priority).toBe(10)
    expect((await storedRule(second.id))?.priority).toBe(20)
    expect(fake.instanceJobs).toEqual([instanceA, instanceA])
  })

  it("lets an instance owner edit only their instance", async () => {
    await rules("instanceOwner").create({ ...https, instanceId: instanceA })
    // They can see the other instance, so this is FORBIDDEN, not NOT_FOUND.
    await rejects(
      rules("instanceOwner").create({ ...https, instanceId: instanceA2 }),
      "FORBIDDEN",
    )
  })

  it("refuses members without firewall:write and a deny override", async () => {
    await rejects(
      rules("member").create({ ...https, instanceId: instanceA }),
      "FORBIDDEN",
    )
    // Owners can't be locked out, so the override goes on the instance owner.
    await withDeny("instanceOwner", "firewall:write", async () => {
      await rejects(
        rules("instanceOwner").create({ ...https, instanceId: instanceA }),
        "FORBIDDEN",
      )
    })
  })

  it("keeps organizations apart", async () => {
    const rule = await rules("owner").create({
      ...https,
      instanceId: instanceA,
    })

    await rejects(
      rules("outsider").list({ instanceId: instanceA }),
      "NOT_FOUND",
    )
    await rejects(
      rules("outsider").update({ enabled: false, id: rule.id }),
      "NOT_FOUND",
    )
    await rejects(rules("outsider").delete({ id: rule.id }), "NOT_FOUND")
    expect(await storedRule(rule.id)).toMatchObject({ enabled: true })
  })

  it("updates a rule's fields and validates the source", async () => {
    const rule = await rules("owner").create({
      ...https,
      instanceId: instanceA,
    })

    const updated = await rules("owner").update({
      comment: "office",
      id: rule.id,
      sourceCidr: "203.0.113.0/24",
      sourceType: "cidr",
    })
    expect(updated).toMatchObject({
      comment: "office",
      sourceCidr: "203.0.113.0/24",
      sourceType: "cidr",
    })

    await rejects(
      rules("owner").update({
        id: rule.id,
        sourceCidr: null,
        sourceType: "cidr",
      }),
      "BAD_REQUEST",
    )
  })

  it("never moves a rule to another instance through update", async () => {
    const rule = await rules("instanceOwner").create({
      ...https,
      instanceId: instanceA,
    })

    await rules("instanceOwner")
      // Not part of the input any more; a caller sending it anyway must not
      // reach another tenant's instance.
      .update({ enabled: false, id: rule.id, instanceId: instanceB } as never)
      .catch(() => undefined)

    expect(await storedRule(rule.id)).toMatchObject({ instanceId: instanceA })
  })

  it("reorders, rejecting anything but the full set of rules", async () => {
    const a = await rules("owner").create({ ...https, instanceId: instanceA })
    const b = await rules("owner").create({
      ...https,
      instanceId: instanceA,
      portRange: "80",
    })

    await rules("owner").reorder({
      instanceId: instanceA,
      orderedRuleIds: [b.id, a.id],
    })
    expect((await storedRule(b.id))?.priority).toBe(10)
    expect((await storedRule(a.id))?.priority).toBe(20)

    await rejects(
      rules("owner").reorder({
        instanceId: instanceA,
        orderedRuleIds: [a.id, a.id],
      }),
      "BAD_REQUEST",
    )
    await rejects(
      rules("owner").reorder({ instanceId: instanceA, orderedRuleIds: [a.id] }),
      "BAD_REQUEST",
    )
  })

  it("deletes a rule and queues a sync", async () => {
    const rule = await rules("owner").create({
      ...https,
      instanceId: instanceA,
    })
    fake.instanceJobs = []

    await rules("owner").delete({ id: rule.id })

    expect(await storedRule(rule.id)).toBeUndefined()
    expect(fake.instanceJobs).toEqual([instanceA])
  })
})
