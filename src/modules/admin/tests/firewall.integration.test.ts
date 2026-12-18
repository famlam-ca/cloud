/**
 * The admin firewall procedures (`admin.firewall.*`, `admin.securityGroup.*`)
 * against a real Postgres, with both sync queues replaced by in-memory fakes.
 * Skipped unless TEST_DATABASE_URL points at a migrated database. Creates its
 * own organizations, users, instances and groups and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/admin/tests
 */
import { sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test"

import type * as FirewallRouterModule from "@/modules/admin/api/routers/firewall"
import type * as SecurityGroupRouterModule from "@/modules/admin/api/routers/security-group"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => ({
  /** Security group sync jobs, by group id. */
  groupJobs: [] as string[],
  /** Instance firewall sync jobs, by instance id. */
  instanceJobs: [] as string[],
  /** Make every enqueue throw, as if Redis were down. */
  queueDown: false,
}))

vi.mock("@/env", () => ({
  env: {
    CLOUD_NETWORK_CIDR: "10.0.3.0/24",
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    PLATFORM_ADMIN_CIDR: "192.0.2.0/24",
    PROXMOX_NODE: "node",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => ({}),
  isProxmoxAlreadyExistsError: () => false,
  isProxmoxNotFoundError: () => false,
}))
vi.mock("@/modules/security-groups/queues/security-group-sync-queue", () => ({
  addSecurityGroupSyncJob: async ({
    securityGroupId,
  }: {
    securityGroupId: string
  }) => {
    if (fake.queueDown) throw new Error("Redis is down")
    fake.groupJobs.push(securityGroupId)
    return { jobId: `group-job-${fake.groupJobs.length}` }
  },
}))
vi.mock("@/modules/instances/queues/firewall-sync-queue", () => ({
  addFirewallSyncJob: async ({ instanceId }: { instanceId: string }) => {
    if (fake.queueDown) throw new Error("Redis is down")
    fake.instanceJobs.push(instanceId)
    return { jobId: `instance-job-${fake.instanceJobs.length}` }
  },
}))

type Person = "admin" | "user"

describe.skipIf(!TEST_DATABASE_URL)("admin firewalls against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `fw-org-a-${run}`
  const orgB = `fw-org-b-${run}`
  const userId = (person: Person) => `fw-${person}-${run}`

  const web = randomUUID()
  const db1 = randomUUID()
  const gone = randomUUID()
  const other = randomUUID()
  const base = 600000 + Math.floor(Math.random() * 90000) * 4

  const groupHttp = randomUUID()
  const groupSsh = randomUUID()
  const groupB = randomUUID()

  let db: (typeof DbModule)["db"]
  let adminFirewallRouter: (typeof FirewallRouterModule)["adminFirewallRouter"]
  let adminSecurityGroupRouter: (typeof SecurityGroupRouterModule)["adminSecurityGroupRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]

  function context(person: Person) {
    const id = userId(person)
    return {
      db,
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
    } as never
  }

  const firewalls = (person: Person) =>
    createCallerFactory(adminFirewallRouter)(context(person))
  const groups = (person: Person) =>
    createCallerFactory(adminSecurityGroupRouter)(context(person))

  async function rejects(promise: Promise<unknown>, code: string) {
    await expect(promise).rejects.toMatchObject({ code })
  }

  async function makeInstance(
    id: string,
    hostname: string,
    organizationId: string,
    vmid: number,
    options: { deleted?: boolean; internetAccess?: boolean } = {},
  ) {
    const deleted = options.deleted ?? false
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status, deleted_at,
        internet_access)
      values (${id}, ${hostname}, ${organizationId}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid},
        ${deleted ? "deleted" : "running"}, ${deleted ? sql`now()` : null},
        ${options.internetAccess ?? true})`)
  }

  async function makeGroup(id: string, name: string, organizationId: string) {
    await db.execute(sql`
      insert into security_group (id, name, organization_id, pve_name, sync_status)
      values (${id}, ${name}, ${organizationId}, ${`sg${id.replaceAll("-", "").slice(0, 12)}`}, 'synced')`)
  }

  async function attach(
    instanceId: string,
    securityGroupId: string,
    organizationId: string,
    minutesAgo: number,
  ) {
    await db.execute(sql`
      insert into instance_security_group (instance_id, security_group_id, organization_id, created_at)
      values (${instanceId}, ${securityGroupId}, ${organizationId}, now() - make_interval(mins => ${minutesAgo}))`)
  }

  async function setInstanceSync(
    id: string,
    status: "failed" | "pending" | "synced",
  ) {
    await db.execute(
      sql`update instance set firewall_sync_status = ${status}, firewall_sync_error = ${status === "failed" ? "boom" : null} where id = ${id}`,
    )
  }

  async function setGroupSync(
    id: string,
    status: "failed" | "pending" | "synced",
  ) {
    await db.execute(
      sql`update security_group set sync_status = ${status}, sync_error = ${status === "failed" ? "boom" : null} where id = ${id}`,
    )
  }

  async function instanceSyncStatus(id: string) {
    const row = await db.query.instanceTable.findFirst({
      columns: { firewallSyncStatus: true },
      where: (i, { eq }) => eq(i.id, id),
    })
    return row?.firewallSyncStatus
  }

  async function groupSyncStatus(id: string) {
    const row = await db.query.securityGroupTable.findFirst({
      columns: { syncStatus: true },
      where: (g, { eq }) => eq(g.id, id),
    })
    return row?.syncStatus
  }

  async function activityOf(referenceId: string) {
    return db.query.activityTable.findMany({
      where: (a, { eq }) => eq(a.referenceId, referenceId),
    })
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ adminFirewallRouter } =
      await import("@/modules/admin/api/routers/firewall"))
    ;({ adminSecurityGroupRouter } =
      await import("@/modules/admin/api/routers/security-group"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${orgA}, 'Org A', ${orgA}), (${orgB}, 'Org B', ${orgB})`,
    )
    for (const person of ["admin", "user"] as const) {
      const id = userId(person)
      await db.execute(
        sql`insert into "user" (id, name, email, role) values (${id}, ${id}, ${`${id}@example.test`}, ${person === "admin" ? "admin" : "user"})`,
      )
    }
    await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${`net-${run}`}, ${`net-${run}`}, '10.0.3.0', '10.0.3.1', 4004, '{1.1.1.1}')`)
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

    await makeInstance(web, `web-${run}`, orgA, base)
    await makeInstance(db1, `db-${run}`, orgA, base + 1, {
      internetAccess: false,
    })
    await makeInstance(gone, `gone-${run}`, orgA, base + 2, { deleted: true })
    await makeInstance(other, `other-${run}`, orgB, base + 3)

    // Saved out of order: the views must sort by priority.
    await db.execute(sql`
      insert into instance_firewall_rule (id, instance_id, action, protocol, source_type, source_cidr, port_range, priority, enabled, comment)
      values
        (${randomUUID()}, ${web}, 'DROP', 'tcp', 'cidr', '203.0.113.0/24', '22', 20, false, 'block office'),
        (${randomUUID()}, ${web}, 'ACCEPT', 'tcp', 'any', null, '443', 10, true, 'https')`)

    await makeGroup(groupHttp, `http-${run}`, orgA)
    await makeGroup(groupSsh, `ssh-${run}`, orgA)
    await makeGroup(groupB, `b-${run}`, orgB)
    await db.execute(sql`
      insert into security_group_rule (id, security_group_id, action, protocol, source_type, port_range, priority, enabled)
      values
        (${randomUUID()}, ${groupHttp}, 'ACCEPT', 'tcp', 'any', '80', 20, false),
        (${randomUUID()}, ${groupHttp}, 'ACCEPT', 'tcp', 'any', '8080', 10, true),
        (${randomUUID()}, ${groupSsh}, 'ACCEPT', 'tcp', 'org', '22', 10, true)`)

    // ssh first, then http: the order Proxmox evaluates them in.
    await attach(web, groupSsh, orgA, 10)
    await attach(web, groupHttp, orgA, 5)
    await attach(gone, groupHttp, orgA, 1)
    await attach(other, groupB, orgB, 1)
  })

  beforeEach(async () => {
    fake.groupJobs = []
    fake.instanceJobs = []
    fake.queueDown = false
    for (const id of [web, db1, gone, other])
      await setInstanceSync(id, "synced")
    for (const id of [groupHttp, groupSsh, groupB]) {
      await setGroupSync(id, "synced")
    }
    await db.execute(
      sql`delete from activity where organization_id in (${orgA}, ${orgB})`,
    )
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(
      sql`delete from activity where organization_id in (${orgA}, ${orgB})`,
    )
    await db.execute(
      sql`delete from instance_security_group where organization_id in (${orgA}, ${orgB})`,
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

  describe("access", () => {
    it("is only for platform admins", async () => {
      await rejects(firewalls("user").list(), "FORBIDDEN")
      await rejects(firewalls("user").get({ id: web }), "FORBIDDEN")
      await rejects(firewalls("user").retryFailed(), "FORBIDDEN")
      await rejects(groups("user").list(), "FORBIDDEN")
      await rejects(groups("user").get({ id: groupHttp }), "FORBIDDEN")
      await rejects(groups("user").retrySync({ id: groupHttp }), "FORBIDDEN")
      await rejects(groups("user").retryFailed(), "FORBIDDEN")
    })

    it("changes nothing when a non-admin tries to retry", async () => {
      await setGroupSync(groupHttp, "failed")
      await setInstanceSync(web, "failed")

      await rejects(groups("user").retrySync({ id: groupHttp }), "FORBIDDEN")
      await rejects(groups("user").retryFailed(), "FORBIDDEN")
      await rejects(firewalls("user").retryFailed(), "FORBIDDEN")

      expect(await groupSyncStatus(groupHttp)).toBe("failed")
      expect(await instanceSyncStatus(web)).toBe("failed")
      expect(fake.groupJobs).toEqual([])
      expect(fake.instanceJobs).toEqual([])
    })
  })

  describe("instance firewalls", () => {
    it("lists every organization's live instances with their rules and groups", async () => {
      const rows = (await firewalls("admin").list()).filter((r) =>
        [orgA, orgB].includes(r.organization.id),
      )

      expect(rows.map((r) => r.id).toSorted()).toEqual(
        [web, db1, other].toSorted(),
      )
      expect(rows.find((r) => r.id === web)).toMatchObject({
        internetAccess: true,
        organization: { id: orgA, name: "Org A", slug: orgA },
        rules: { disabled: 1, total: 2 },
        securityGroups: [
          { id: groupSsh, syncStatus: "synced" },
          { id: groupHttp, syncStatus: "synced" },
        ],
      })
      expect(rows.find((r) => r.id === db1)).toMatchObject({
        internetAccess: false,
        rules: { disabled: 0, total: 0 },
        securityGroups: [],
      })
    })

    it("puts failed syncs first", async () => {
      await setInstanceSync(other, "failed")
      await setInstanceSync(db1, "pending")

      const rows = (await firewalls("admin").list()).filter((r) =>
        [orgA, orgB].includes(r.organization.id),
      )

      expect(rows.map((r) => r.id)).toEqual([other, db1, web])
      expect(rows[0]).toMatchObject({
        firewallSyncError: "boom",
        firewallSyncStatus: "failed",
      })
    })

    it("shows the full chain in evaluation order", async () => {
      const firewall = await firewalls("admin").get({ id: web })

      expect(firewall.instance).toMatchObject({
        hostname: `web-${run}`,
        organization: { id: orgA },
      })
      expect(firewall.rules.map((r) => r.portRange)).toEqual(["443", "22"])
      expect(firewall.securityGroups.map((g) => g.id)).toEqual([
        groupSsh,
        groupHttp,
      ])
      expect(firewall.securityGroups[1]?.rules.map((r) => r.portRange)).toEqual(
        ["8080", "80"],
      )
      expect(firewall.policy).toEqual({ in: "DROP", out: "ACCEPT" })
      expect(firewall.operatorRules).toEqual([
        {
          action: "ACCEPT",
          comment: "Platform operator SSH access",
          direction: "in",
          peer: "192.0.2.0/24",
          port: "22",
          protocol: "tcp",
        },
      ])
      expect(firewall.platformRules.map((r) => r.peer)).toEqual([
        `+org_${orgA}`,
        "10.0.3.0/24",
      ])
      expect(firewall.platformRules.some((r) => r.direction === "out")).toBe(
        false,
      )
    })

    it("includes the outbound block when internet access is off", async () => {
      const firewall = await firewalls("admin").get({ id: db1 })

      expect(
        firewall.platformRules.filter((r) => r.direction === "out"),
      ).toEqual([
        expect.objectContaining({ action: "ACCEPT", peer: `+org_${orgA}` }),
        expect.objectContaining({ action: "DROP", peer: "0.0.0.0/0" }),
      ])
    })

    it("answers NOT_FOUND for an unknown instance", async () => {
      await rejects(firewalls("admin").get({ id: randomUUID() }), "NOT_FOUND")
    })

    it("retries every failed live instance and logs it to its organization", async () => {
      await setInstanceSync(web, "failed")
      await setInstanceSync(other, "failed")
      await setInstanceSync(gone, "failed")

      const result = await firewalls("admin").retryFailed()

      expect(result.queued).toBeGreaterThanOrEqual(2)
      expect(fake.instanceJobs).toEqual(expect.arrayContaining([web, other]))
      expect(fake.instanceJobs).not.toContain(gone)
      expect(await instanceSyncStatus(web)).toBe("pending")
      expect(await instanceSyncStatus(other)).toBe("pending")
      expect(await instanceSyncStatus(gone)).toBe("failed")
      expect(await instanceSyncStatus(db1)).toBe("synced")

      const [entry] = await activityOf(other)
      expect(entry).toMatchObject({
        actorId: userId("admin"),
        organizationId: orgB,
        type: "firewall_sync_retry_requested",
      })
    })

    it("puts instances back to failed when their sync could not be queued", async () => {
      await setInstanceSync(web, "failed")
      fake.queueDown = true

      await rejects(firewalls("admin").retryFailed(), "INTERNAL_SERVER_ERROR")

      expect(await instanceSyncStatus(web)).toBe("failed")
      expect(await activityOf(web)).toEqual([])
    })
  })

  describe("security groups", () => {
    it("lists every organization's groups with counts", async () => {
      const rows = (await groups("admin").list()).filter((r) =>
        [orgA, orgB].includes(r.organization.id),
      )

      expect(rows.map((r) => r.id).toSorted()).toEqual(
        [groupHttp, groupSsh, groupB].toSorted(),
      )
      expect(rows.find((r) => r.id === groupHttp)).toMatchObject({
        // the deleted instance does not count
        attachedCount: 1,
        disabledRuleCount: 1,
        organization: { id: orgA, name: "Org A", slug: orgA },
        ruleCount: 2,
      })
      expect(rows.find((r) => r.id === groupB)).toMatchObject({
        attachedCount: 1,
        organization: { id: orgB },
        ruleCount: 0,
      })
    })

    it("puts failed syncs first", async () => {
      await setGroupSync(groupB, "failed")

      const rows = (await groups("admin").list()).filter((r) =>
        [orgA, orgB].includes(r.organization.id),
      )

      expect(rows[0]).toMatchObject({
        id: groupB,
        syncError: "boom",
        syncStatus: "failed",
      })
    })

    it("gets a group with its rules in order and its live instances", async () => {
      const group = await groups("admin").get({ id: groupHttp })

      expect(group).toMatchObject({
        name: `http-${run}`,
        organization: { id: orgA },
      })
      expect(group.rules.map((r) => r.portRange)).toEqual(["8080", "80"])
      expect(group.instances.map((i) => i.id)).toEqual([web])
    })

    it("answers NOT_FOUND for an unknown group", async () => {
      await rejects(groups("admin").get({ id: randomUUID() }), "NOT_FOUND")
      await rejects(
        groups("admin").retrySync({ id: randomUUID() }),
        "NOT_FOUND",
      )
    })

    it("queues a sync of one group and logs it to its organization", async () => {
      await setGroupSync(groupB, "failed")

      await groups("admin").retrySync({ id: groupB })

      expect(fake.groupJobs).toEqual([groupB])
      expect(await groupSyncStatus(groupB)).toBe("pending")
      const [entry] = await activityOf(groupB)
      expect(entry).toMatchObject({
        actorId: userId("admin"),
        organizationId: orgB,
        referenceType: "security_group",
        type: "security_group_sync_retry_requested",
      })
    })

    it("leaves the status alone when the sync could not be queued", async () => {
      await setGroupSync(groupB, "failed")
      fake.queueDown = true

      await rejects(
        groups("admin").retrySync({ id: groupB }),
        "INTERNAL_SERVER_ERROR",
      )

      expect(await groupSyncStatus(groupB)).toBe("failed")
      expect(await activityOf(groupB)).toEqual([])
    })

    it("retries only the groups whose sync failed", async () => {
      await setGroupSync(groupHttp, "failed")
      await setGroupSync(groupB, "failed")

      const result = await groups("admin").retryFailed()

      expect(result.queued).toBeGreaterThanOrEqual(2)
      expect(fake.groupJobs).toEqual(
        expect.arrayContaining([groupHttp, groupB]),
      )
      expect(fake.groupJobs).not.toContain(groupSsh)
      expect(await groupSyncStatus(groupHttp)).toBe("pending")
      expect(await groupSyncStatus(groupB)).toBe("pending")
      expect(await groupSyncStatus(groupSsh)).toBe("synced")
    })

    it("puts groups back to failed when their sync could not be queued", async () => {
      await setGroupSync(groupHttp, "failed")
      fake.queueDown = true

      await rejects(groups("admin").retryFailed(), "INTERNAL_SERVER_ERROR")

      expect(await groupSyncStatus(groupHttp)).toBe("failed")
      expect(await activityOf(groupHttp)).toEqual([])
    })
  })

  describe("deleting groups", () => {
    async function groupExists(id: string) {
      const row = await db.query.securityGroupTable.findFirst({
        columns: { id: true },
        where: (g, { eq }) => eq(g.id, id),
      })
      return row !== undefined
    }

    it("is only for platform admins and changes nothing otherwise", async () => {
      const spare = randomUUID()
      await makeGroup(spare, `spare-${run}`, orgB)

      await rejects(groups("user").delete({ id: spare }), "FORBIDDEN")

      expect(await groupExists(spare)).toBe(true)
      expect(fake.groupJobs).toEqual([])
      await groups("admin").delete({ id: spare })
    })

    it("deletes any organization's detached group, queues its removal and logs it to that organization", async () => {
      const spare = randomUUID()
      await makeGroup(spare, `spare-${run}`, orgB)

      await expect(groups("admin").delete({ id: spare })).resolves.toEqual({
        id: spare,
      })

      expect(await groupExists(spare)).toBe(false)
      expect(fake.groupJobs).toEqual([spare])
      const [entry] = await activityOf(spare)
      expect(entry).toMatchObject({
        actorId: userId("admin"),
        organizationId: orgB,
        referenceType: "security_group",
        type: "security_group_deleted",
      })
    })

    it("refuses while a live instance uses the group and names it", async () => {
      await expect(groups("admin").delete({ id: groupSsh })).rejects.toThrow(
        `web-${run}`,
      )
      await rejects(groups("admin").delete({ id: groupSsh }), "CONFLICT")

      expect(await groupExists(groupSsh)).toBe(true)
      expect(fake.groupJobs).toEqual([])
      expect(await activityOf(groupSsh)).toEqual([])
    })

    it("ignores attachments on deleted instances", async () => {
      const spare = randomUUID()
      await makeGroup(spare, `spare-${run}`, orgA)
      await attach(gone, spare, orgA, 1)

      await groups("admin").delete({ id: spare })

      expect(await groupExists(spare)).toBe(false)
    })

    it("answers NOT_FOUND for an unknown group", async () => {
      await rejects(groups("admin").delete({ id: randomUUID() }), "NOT_FOUND")
    })
  })

  describe("editing rules", () => {
    const https = {
      action: "ACCEPT",
      portRange: "443",
      protocol: "tcp",
      sourceType: "any",
    } as const

    afterEach(async () => {
      await db.execute(
        sql`delete from instance_firewall_rule where instance_id = ${db1}`,
      )
      await db.execute(
        sql`delete from security_group_rule where security_group_id = ${groupB}`,
      )
    })

    async function instanceRules(instanceId: string) {
      return db.query.instanceFirewallRuleTable.findMany({
        orderBy: (r, { asc }) => asc(r.priority),
        where: (r, { eq }) => eq(r.instanceId, instanceId),
      })
    }

    async function groupRules(securityGroupId: string) {
      return db.query.securityGroupRuleTable.findMany({
        orderBy: (r, { asc }) => asc(r.priority),
        where: (r, { eq }) => eq(r.securityGroupId, securityGroupId),
      })
    }

    it("is only for platform admins and changes nothing otherwise", async () => {
      const { id: ruleId } = await firewalls("admin").createRule({
        ...https,
        instanceId: db1,
      })
      const { id: groupRuleId } = await groups("admin").createRule({
        ...https,
        securityGroupId: groupB,
      })

      await rejects(
        firewalls("user").createRule({ ...https, instanceId: db1 }),
        "FORBIDDEN",
      )
      await rejects(
        firewalls("user").updateRule({ enabled: false, id: ruleId }),
        "FORBIDDEN",
      )
      await rejects(firewalls("user").deleteRule({ id: ruleId }), "FORBIDDEN")
      await rejects(
        firewalls("user").reorderRules({
          instanceId: db1,
          orderedRuleIds: [ruleId],
        }),
        "FORBIDDEN",
      )
      await rejects(
        groups("user").createRule({ ...https, securityGroupId: groupB }),
        "FORBIDDEN",
      )
      await rejects(
        groups("user").updateRule({ enabled: false, id: groupRuleId }),
        "FORBIDDEN",
      )
      await rejects(groups("user").deleteRule({ id: groupRuleId }), "FORBIDDEN")
      await rejects(
        groups("user").reorderRules({
          orderedRuleIds: [groupRuleId],
          securityGroupId: groupB,
        }),
        "FORBIDDEN",
      )

      expect(await instanceRules(db1)).toEqual([
        expect.objectContaining({ enabled: true, id: ruleId }),
      ])
      expect(await groupRules(groupB)).toEqual([
        expect.objectContaining({ enabled: true, id: groupRuleId }),
      ])
    })

    it("edits any organization's instance rules and logs it to that organization", async () => {
      const first = await firewalls("admin").createRule({
        ...https,
        instanceId: db1,
      })
      const second = await firewalls("admin").createRule({
        ...https,
        instanceId: db1,
        portRange: "80",
      })

      expect(fake.instanceJobs).toEqual([db1, db1])
      expect(await instanceSyncStatus(db1)).toBe("pending")

      await firewalls("admin").updateRule({
        comment: "office only",
        id: first.id,
        sourceCidr: "203.0.113.0/24",
        sourceType: "cidr",
      })
      await firewalls("admin").reorderRules({
        instanceId: db1,
        orderedRuleIds: [second.id, first.id],
      })
      await firewalls("admin").deleteRule({ id: second.id })

      expect(await instanceRules(db1)).toEqual([
        expect.objectContaining({
          comment: "office only",
          id: first.id,
          priority: 20,
          sourceCidr: "203.0.113.0/24",
        }),
      ])

      const logged = await activityOf(db1)
      expect(logged.map((a) => a.type).toSorted()).toEqual(
        [
          "firewall_rule_created",
          "firewall_rule_created",
          "firewall_rule_deleted",
          "firewall_rule_reordered",
          "firewall_rule_updated",
        ].toSorted(),
      )
      expect(
        logged.every(
          (a) => a.actorId === userId("admin") && a.organizationId === orgA,
        ),
      ).toBe(true)
    })

    it("never moves a rule to another instance", async () => {
      const rule = await firewalls("admin").createRule({
        ...https,
        instanceId: db1,
      })

      await firewalls("admin").updateRule({
        enabled: false,
        id: rule.id,
        instanceId: other,
      } as never)

      expect(await instanceRules(db1)).toEqual([
        expect.objectContaining({ enabled: false, id: rule.id }),
      ])
    })

    it("validates the source and the order", async () => {
      const rule = await firewalls("admin").createRule({
        ...https,
        instanceId: db1,
      })

      await rejects(
        firewalls("admin").updateRule({
          id: rule.id,
          sourceCidr: null,
          sourceType: "cidr",
        }),
        "BAD_REQUEST",
      )
      await rejects(
        firewalls("admin").reorderRules({
          instanceId: db1,
          orderedRuleIds: [rule.id, rule.id],
        }),
        "BAD_REQUEST",
      )
    })

    it("refuses to edit a deleted instance's firewall", async () => {
      await rejects(
        firewalls("admin").createRule({ ...https, instanceId: gone }),
        "BAD_REQUEST",
      )
      await rejects(
        firewalls("admin").createRule({ ...https, instanceId: randomUUID() }),
        "NOT_FOUND",
      )
    })

    it("edits any organization's group rules and logs it to that organization", async () => {
      const first = await groups("admin").createRule({
        ...https,
        securityGroupId: groupB,
      })
      const second = await groups("admin").createRule({
        ...https,
        portRange: "80",
        securityGroupId: groupB,
      })

      expect(fake.groupJobs).toEqual([groupB, groupB])
      expect(await groupSyncStatus(groupB)).toBe("pending")

      await groups("admin").updateRule({ enabled: false, id: first.id })
      await groups("admin").reorderRules({
        orderedRuleIds: [second.id, first.id],
        securityGroupId: groupB,
      })
      await groups("admin").deleteRule({ id: second.id })

      expect(await groupRules(groupB)).toEqual([
        expect.objectContaining({ enabled: false, id: first.id, priority: 20 }),
      ])

      const logged = await activityOf(groupB)
      expect(logged).toHaveLength(5)
      expect(
        logged.every(
          (a) =>
            a.actorId === userId("admin") &&
            a.organizationId === orgB &&
            a.referenceType === "security_group",
        ),
      ).toBe(true)
    })

    it("answers NOT_FOUND for unknown groups and rules", async () => {
      await rejects(
        groups("admin").createRule({ ...https, securityGroupId: randomUUID() }),
        "NOT_FOUND",
      )
      await rejects(
        groups("admin").updateRule({ enabled: false, id: randomUUID() }),
        "NOT_FOUND",
      )
      await rejects(
        firewalls("admin").deleteRule({ id: randomUUID() }),
        "NOT_FOUND",
      )
    })
  })
})
