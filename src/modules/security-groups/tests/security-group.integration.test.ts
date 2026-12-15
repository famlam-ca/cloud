/**
 * The security group procedures (`securityGroup.*`, `securityGroupRule.*`,
 * `securityGroupAttachment.*`) against a real Postgres, with Proxmox and both
 * sync queues replaced by in-memory fakes. Skipped unless TEST_DATABASE_URL
 * points at a migrated database. Creates its own organizations, users and
 * instances and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/security-groups/tests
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

import type * as AttachmentRouterModule from "@/modules/security-groups/api/routers/attachment"
import type * as SecurityGroupRouterModule from "@/modules/security-groups/api/routers/security-group"
import type * as RuleRouterModule from "@/modules/security-groups/api/routers/security-group-rule"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => ({
  /** Security group sync jobs, by Proxmox name. */
  groupJobs: [] as string[],
  /** Proxmox cluster security groups: name -> rules. */
  groups: new Map<string, unknown[]>(),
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
vi.mock("@/lib/proxmox", () => ({
  getProxmoxClient: () => ({
    cluster: {
      firewall: {
        groups: {
          $: (group: string) => ({
            $: (pos: string) => ({
              $delete: async () => {
                fake.groups.get(group)?.splice(Number(pos), 1)
                return null
              },
            }),
            $delete: async () => {
              fake.groups.delete(group)
              return null
            },
            $get: async () =>
              (fake.groups.get(group) ?? []).map((rule, pos) => ({
                ...(rule as object),
                pos,
              })),
            $post: async (rule: unknown) => {
              fake.groups.get(group)?.unshift(rule)
              return null
            },
          }),
          $get: async () => [...fake.groups.keys()].map((group) => ({ group })),
          $post: async ({ group }: { group: string }) => {
            if (fake.groups.has(group)) throw new Error("already exists")
            fake.groups.set(group, [])
            return null
          },
        },
        ipset: { $post: async () => null },
      },
    },
  }),
  isProxmoxAlreadyExistsError: (e: unknown) =>
    e instanceof Error && /already exists/.test(e.message),
  isProxmoxNotFoundError: (e: unknown) =>
    e instanceof Error && /no such|not found/.test(e.message),
}))
vi.mock("@/modules/security-groups/queues/security-group-sync-queue", () => ({
  addSecurityGroupSyncJob: async ({ pveName }: { pveName: string }) => {
    fake.groupJobs.push(pveName)
    return { jobId: `group-job-${fake.groupJobs.length}` }
  },
}))
vi.mock("@/modules/instances/queues/firewall-sync-queue", () => ({
  addFirewallSyncJob: async ({ instanceId }: { instanceId: string }) => {
    fake.instanceJobs.push(instanceId)
    return { jobId: `instance-job-${fake.instanceJobs.length}` }
  },
}))

type Person = "admin" | "instanceOwner" | "member" | "outsider" | "owner"

describe.skipIf(!TEST_DATABASE_URL)("security groups against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `sg-org-a-${run}`
  const orgB = `sg-org-b-${run}`
  const userId = (person: Person) => `sg-${person}-${run}`
  const memberId = (person: Person) => `m-${userId(person)}`
  const instanceA = randomUUID()
  const instanceA2 = randomUUID()
  const instanceGone = randomUUID()
  const instanceB = randomUUID()
  const base = 700000 + Math.floor(Math.random() * 90000) * 4

  let db: (typeof DbModule)["db"]
  let securityGroupRouter: (typeof SecurityGroupRouterModule)["securityGroupRouter"]
  let securityGroupRuleRouter: (typeof RuleRouterModule)["securityGroupRuleRouter"]
  let securityGroupAttachmentRouter: (typeof AttachmentRouterModule)["securityGroupAttachmentRouter"]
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

  const groups = (person: Person) =>
    createCallerFactory(securityGroupRouter)(context(person))
  const rules = (person: Person) =>
    createCallerFactory(securityGroupRuleRouter)(context(person))
  const attachments = (person: Person) =>
    createCallerFactory(securityGroupAttachmentRouter)(context(person))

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
    deleted = false,
  ) {
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status, deleted_at)
      values (${id}, ${hostname}, ${organizationId}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid},
        ${deleted ? "deleted" : "running"}, ${deleted ? sql`now()` : null})`)
  }

  async function denyOverride(
    person: Person,
    permission: string,
    instanceId: string | null = null,
  ) {
    const id = randomUUID()
    await db.execute(
      sql`insert into access_override (id, member_id, permission, effect, instance_id) values (${id}, ${memberId(person)}, ${permission}, 'deny', ${instanceId})`,
    )
    return async () => {
      await db.execute(sql`delete from access_override where id = ${id}`)
    }
  }

  async function withDeny(
    person: Person,
    permission: string,
    instanceId: string | null,
    body: () => Promise<void>,
  ) {
    const undo = await denyOverride(person, permission, instanceId)
    try {
      await body()
    } finally {
      await undo()
    }
  }

  async function createGroup(name = `web-${randomUUID().slice(0, 6)}`) {
    return groups("owner").create({ description: "HTTP in", name })
  }

  async function pveNameOf(securityGroupId: string) {
    const row = await db.query.securityGroupTable.findFirst({
      where: (g, { eq }) => eq(g.id, securityGroupId),
    })
    return row?.pveName
  }

  async function instanceSyncStatus(instanceId: string) {
    const row = await db.query.instanceTable.findFirst({
      columns: { firewallSyncStatus: true },
      where: (i, { eq }) => eq(i.id, instanceId),
    })
    return row?.firewallSyncStatus
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ securityGroupRouter } =
      await import("@/modules/security-groups/api/routers/security-group"))
    ;({ securityGroupRuleRouter } =
      await import("@/modules/security-groups/api/routers/security-group-rule"))
    ;({ securityGroupAttachmentRouter } =
      await import("@/modules/security-groups/api/routers/attachment"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
    )
    await db.execute(sql`insert into network (id, name, network, gateway, vlan_id, dns_servers)
      values (${`net-${run}`}, ${`net-${run}`}, '10.0.3.0', '10.0.3.1', 4003, '{1.1.1.1}')`)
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
    await makePerson("admin", orgA, "admin")
    await makePerson("member", orgA, "member")
    await makePerson("instanceOwner", orgA, "member")
    await makePerson("outsider", orgB, "owner")

    await makeInstance(instanceA, `web-a-${run}`, orgA, base)
    await makeInstance(instanceA2, `web-a2-${run}`, orgA, base + 1)
    await makeInstance(instanceGone, `gone-${run}`, orgA, base + 2, true)
    await makeInstance(instanceB, `web-b-${run}`, orgB, base + 3)

    await db.execute(
      sql`insert into access_binding (id, member_id, instance_id, role) values (${randomUUID()}, ${memberId("instanceOwner")}, ${instanceA}, 'instance-owner')`,
    )
  })

  beforeEach(async () => {
    fake.groupJobs = []
    fake.instanceJobs = []
    await db.execute(
      sql`delete from instance_security_group where organization_id in (${orgA}, ${orgB})`,
    )
    await db.execute(
      sql`delete from security_group where organization_id in (${orgA}, ${orgB})`,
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

  describe("groups", () => {
    it("creates the Proxmox group under a generated name", async () => {
      const group = await createGroup("web")
      const pveName = await pveNameOf(group.id)

      expect(group).toMatchObject({
        attachedCount: 0,
        description: "HTTP in",
        name: "web",
        ruleCount: 0,
        syncStatus: "synced",
      })
      expect(pveName).toMatch(/^sg[a-z2-7]{12}$/)
      expect(fake.groups.has(pveName ?? "")).toBe(true)
      expect(fake.groups.get(pveName ?? "")).toEqual([])
    })

    it("rejects a duplicate name in the same organization", async () => {
      await createGroup("dup")
      await rejects(createGroup("dup"), "CONFLICT")
    })

    it("renames without touching Proxmox or instances", async () => {
      const group = await createGroup("old")
      const pveName = await pveNameOf(group.id)

      const updated = await groups("owner").update({
        description: "",
        id: group.id,
        name: "new",
      })

      expect(updated).toMatchObject({ description: null, name: "new" })
      expect(await pveNameOf(group.id)).toBe(pveName)
      expect(fake.groupJobs).toEqual([])
      expect(fake.instanceJobs).toEqual([])
    })

    it("lets members read groups", async () => {
      const group = await createGroup()
      expect((await groups("member").list()).map((g) => g.id)).toContain(
        group.id,
      )
      await expect(
        groups("member").get({ id: group.id }),
      ).resolves.toMatchObject({ id: group.id })
      await expect(
        rules("member").list({ securityGroupId: group.id }),
      ).resolves.toEqual([])
    })

    it("forbids members from creating, changing or deleting groups", async () => {
      const group = await createGroup()
      await rejects(groups("member").create({ name: "x" }), "FORBIDDEN")
      await rejects(
        groups("member").update({ id: group.id, name: "x" }),
        "FORBIDDEN",
      )
      await rejects(groups("member").delete({ id: group.id }), "FORBIDDEN")
      await rejects(
        rules("member").create({
          action: "ACCEPT",
          protocol: "tcp",
          securityGroupId: group.id,
          sourceType: "any",
        }),
        "FORBIDDEN",
      )
      await rejects(groups("member").retrySync({ id: group.id }), "FORBIDDEN")
    })

    it("honours a deny override on securityGroup:update", async () => {
      const group = await createGroup()
      await withDeny("admin", "securityGroup:update", null, async () => {
        await rejects(
          rules("admin").create({
            action: "ACCEPT",
            protocol: "tcp",
            securityGroupId: group.id,
            sourceType: "any",
          }),
          "FORBIDDEN",
        )
        await rejects(
          groups("admin").update({ id: group.id, name: "x" }),
          "FORBIDDEN",
        )
        // reading is unaffected
        await expect(
          groups("admin").get({ id: group.id }),
        ).resolves.toBeTruthy()
      })
    })

    it("honours a deny override on securityGroup:read", async () => {
      await createGroup()
      await withDeny("member", "securityGroup:read", null, async () => {
        await rejects(groups("member").list(), "FORBIDDEN")
      })
    })
  })

  describe("rules", () => {
    it("keeps rules in order and only syncs the group", async () => {
      const group = await createGroup()
      const pveName = await pveNameOf(group.id)
      const owner = rules("owner")

      const ssh = await owner.create({
        action: "ACCEPT",
        comment: "ssh",
        portRange: "22",
        protocol: "tcp",
        securityGroupId: group.id,
        sourceType: "any",
      })
      const office = await owner.create({
        action: "ACCEPT",
        comment: "office",
        protocol: "any",
        securityGroupId: group.id,
        sourceCidr: "203.0.113.0/24",
        sourceType: "cidr",
      })

      let list = await owner.list({ securityGroupId: group.id })
      expect(list.map((r) => r.comment)).toEqual(["ssh", "office"])

      await owner.reorder({
        orderedRuleIds: [office.id, ssh.id],
        securityGroupId: group.id,
      })
      await owner.update({ comment: "ssh only", id: ssh.id })

      list = await owner.list({ securityGroupId: group.id })
      expect(list.map((r) => r.comment)).toEqual(["office", "ssh only"])

      await owner.delete({ id: office.id })
      list = await owner.list({ securityGroupId: group.id })
      expect(list.map((r) => r.id)).toEqual([ssh.id])

      expect(fake.groupJobs.length).toBe(5)
      expect(new Set(fake.groupJobs)).toEqual(new Set([pveName]))
      expect(fake.instanceJobs).toEqual([])

      const summary = await groups("owner").get({ id: group.id })
      expect(summary).toMatchObject({ ruleCount: 1, syncStatus: "pending" })
    })

    it("validates rules like instance firewall rules", async () => {
      const group = await createGroup()
      await rejects(
        rules("owner").create({
          action: "ACCEPT",
          protocol: "tcp",
          securityGroupId: group.id,
          sourceType: "cidr",
        }),
        "BAD_REQUEST",
      )
      await rejects(
        rules("owner").create({
          action: "ACCEPT",
          protocol: "tcp",
          securityGroupId: group.id,
          sourceCidr: "10.0.0.1/8",
          sourceType: "cidr",
        }),
        "BAD_REQUEST",
      )
      const rule = await rules("owner").create({
        action: "ACCEPT",
        protocol: "tcp",
        securityGroupId: group.id,
        sourceType: "any",
      })
      await rejects(
        rules("owner").update({ id: rule.id, sourceType: "cidr" }),
        "BAD_REQUEST",
      )
    })

    it("rejects a reorder that is not the full set of rules", async () => {
      const group = await createGroup()
      const rule = await rules("owner").create({
        action: "ACCEPT",
        protocol: "tcp",
        securityGroupId: group.id,
        sourceType: "any",
      })
      await rejects(
        rules("owner").reorder({
          orderedRuleIds: [rule.id, rule.id],
          securityGroupId: group.id,
        }),
        "BAD_REQUEST",
      )
    })
  })

  describe("attachments", () => {
    it("lets an instance owner attach and detach on their instance", async () => {
      const web = await createGroup("web")
      const db1 = await createGroup("db")
      const owner = attachments("instanceOwner")

      await owner.attach({ instanceId: instanceA, securityGroupId: web.id })
      await owner.attach({ instanceId: instanceA, securityGroupId: db1.id })

      expect(await instanceSyncStatus(instanceA)).toBe("pending")
      expect(fake.instanceJobs).toEqual([instanceA, instanceA])
      expect(fake.groupJobs).toEqual([])

      const attached = await owner.listForInstance({ instanceId: instanceA })
      expect(attached.map((g) => g.name)).toEqual(["web", "db"])

      await rejects(
        owner.attach({ instanceId: instanceA, securityGroupId: web.id }),
        "CONFLICT",
      )

      await owner.detach({ instanceId: instanceA, securityGroupId: web.id })
      expect(
        (await owner.listForInstance({ instanceId: instanceA })).map(
          (g) => g.name,
        ),
      ).toEqual(["db"])
      expect(fake.instanceJobs).toEqual([instanceA, instanceA, instanceA])

      await rejects(
        owner.detach({ instanceId: instanceA, securityGroupId: web.id }),
        "NOT_FOUND",
      )

      const logged = await db.query.activityTable.findMany({
        where: (a, { and, eq }) =>
          and(eq(a.organizationId, orgA), eq(a.referenceId, instanceA)),
      })
      expect(logged.map((a) => a.type)).toEqual(
        expect.arrayContaining([
          "security_group_attached",
          "security_group_detached",
        ]),
      )
    })

    it("needs firewall:write on the instance", async () => {
      const group = await createGroup()
      // members can read every instance but not change its firewall
      await rejects(
        attachments("member").attach({
          instanceId: instanceA,
          securityGroupId: group.id,
        }),
        "FORBIDDEN",
      )
      // the instance owner has no binding on instance A2
      await rejects(
        attachments("instanceOwner").attach({
          instanceId: instanceA2,
          securityGroupId: group.id,
        }),
        "FORBIDDEN",
      )
    })

    it("honours an instance-scoped deny on firewall:write", async () => {
      const group = await createGroup()
      await withDeny("instanceOwner", "firewall:write", instanceA, async () => {
        await rejects(
          attachments("instanceOwner").attach({
            instanceId: instanceA,
            securityGroupId: group.id,
          }),
          "FORBIDDEN",
        )
      })
      // the owner's other permissions on other instances are untouched
      await withDeny("admin", "firewall:write", instanceA, async () => {
        await expect(
          attachments("admin").attach({
            instanceId: instanceA2,
            securityGroupId: group.id,
          }),
        ).resolves.toBeTruthy()
      })
    })

    it("needs securityGroup:read to attach", async () => {
      const group = await createGroup()
      await withDeny("instanceOwner", "securityGroup:read", null, async () => {
        await rejects(
          attachments("instanceOwner").attach({
            instanceId: instanceA,
            securityGroupId: group.id,
          }),
          "FORBIDDEN",
        )
      })
    })

    it("does not attach to instances that are being deleted", async () => {
      const group = await createGroup()
      await db.execute(
        sql`update instance set status = 'pending_deletion' where id = ${instanceA2}`,
      )
      try {
        await rejects(
          attachments("owner").attach({
            instanceId: instanceA2,
            securityGroupId: group.id,
          }),
          "PRECONDITION_FAILED",
        )
      } finally {
        await db.execute(
          sql`update instance set status = 'running' where id = ${instanceA2}`,
        )
      }
    })
  })

  describe("organization isolation", () => {
    it("hides a group from other organizations", async () => {
      const group = await createGroup()
      const rule = await rules("owner").create({
        action: "ACCEPT",
        protocol: "tcp",
        securityGroupId: group.id,
        sourceType: "any",
      })
      const outsider = groups("outsider")

      expect(await outsider.list()).toEqual([])
      await rejects(outsider.get({ id: group.id }), "NOT_FOUND")
      await rejects(outsider.update({ id: group.id, name: "x" }), "NOT_FOUND")
      await rejects(outsider.delete({ id: group.id }), "NOT_FOUND")
      await rejects(outsider.retrySync({ id: group.id }), "NOT_FOUND")
      await rejects(outsider.attachments({ id: group.id }), "NOT_FOUND")
      await rejects(
        rules("outsider").list({ securityGroupId: group.id }),
        "NOT_FOUND",
      )
      await rejects(
        rules("outsider").create({
          action: "ACCEPT",
          protocol: "tcp",
          securityGroupId: group.id,
          sourceType: "any",
        }),
        "NOT_FOUND",
      )
      await rejects(
        rules("outsider").update({ comment: "x", id: rule.id }),
        "NOT_FOUND",
      )
      await rejects(rules("outsider").delete({ id: rule.id }), "NOT_FOUND")
      await rejects(
        rules("outsider").reorder({
          orderedRuleIds: [rule.id],
          securityGroupId: group.id,
        }),
        "NOT_FOUND",
      )
    })

    it("never attaches across organizations", async () => {
      const groupA = await createGroup()
      const groupB = await groups("outsider").create({ name: "b" })

      // another org's group on your own instance
      await rejects(
        attachments("outsider").attach({
          instanceId: instanceB,
          securityGroupId: groupA.id,
        }),
        "NOT_FOUND",
      )
      await rejects(
        attachments("owner").attach({
          instanceId: instanceA,
          securityGroupId: groupB.id,
        }),
        "NOT_FOUND",
      )
      // your own group on another org's instance
      await rejects(
        attachments("owner").attach({
          instanceId: instanceB,
          securityGroupId: groupA.id,
        }),
        "NOT_FOUND",
      )
      await rejects(
        attachments("outsider").listForInstance({ instanceId: instanceA }),
        "NOT_FOUND",
      )
      expect(fake.instanceJobs).toEqual([])
    })

    it("refuses a cross-organization attachment in the database too", async () => {
      const groupB = await groups("outsider").create({ name: "b" })
      await expect(
        db.execute(
          sql`insert into instance_security_group (instance_id, security_group_id, organization_id) values (${instanceA}, ${groupB.id}, ${orgA})`,
        ),
      ).rejects.toThrow()
      await expect(
        db.execute(
          sql`insert into instance_security_group (instance_id, security_group_id, organization_id) values (${instanceA}, ${groupB.id}, ${orgB})`,
        ),
      ).rejects.toThrow()
    })
  })

  describe("deletion", () => {
    it("is blocked while the group is attached, naming the instances", async () => {
      const group = await createGroup()
      await attachments("owner").attach({
        instanceId: instanceA,
        securityGroupId: group.id,
      })
      await attachments("owner").attach({
        instanceId: instanceA2,
        securityGroupId: group.id,
      })

      await expect(groups("owner").delete({ id: group.id })).rejects.toThrow(
        `Detach this security group from web-a-${run}, web-a2-${run} before deleting it.`,
      )
      expect(fake.groupJobs).toEqual([])
      await expect(
        groups("owner").get({ id: group.id }),
      ).resolves.toMatchObject({ attachedCount: 2 })
    })

    it("does not name instances the caller can not see", async () => {
      const group = await createGroup()
      await attachments("owner").attach({
        instanceId: instanceA,
        securityGroupId: group.id,
      })
      await attachments("owner").attach({
        instanceId: instanceA2,
        securityGroupId: group.id,
      })

      await withDeny("admin", "instance:read", instanceA2, async () => {
        const error = await groups("admin")
          .delete({ id: group.id })
          .catch((e: unknown) => e)
        expect(error).toMatchObject({ code: "CONFLICT" })
        const message = (error as Error).message
        expect(message).toContain(`web-a-${run}`)
        expect(message).toContain("1 other instance")
        expect(message).not.toContain(`web-a2-${run}`)

        const visible = await groups("admin").attachments({ id: group.id })
        expect(visible.instances.map((i) => i.id)).toEqual([instanceA])
        expect(visible.hiddenCount).toBe(1)
      })
    })

    it("deletes a detached group and queues its removal from Proxmox", async () => {
      const group = await createGroup()
      const pveName = await pveNameOf(group.id)
      await rules("owner").create({
        action: "ACCEPT",
        protocol: "tcp",
        securityGroupId: group.id,
        sourceType: "any",
      })
      await attachments("owner").attach({
        instanceId: instanceA,
        securityGroupId: group.id,
      })
      await attachments("owner").detach({
        instanceId: instanceA,
        securityGroupId: group.id,
      })
      fake.groupJobs = []

      await groups("owner").delete({ id: group.id })

      expect(fake.groupJobs).toEqual([pveName])
      await rejects(groups("owner").get({ id: group.id }), "NOT_FOUND")
      const leftover = await db.query.securityGroupRuleTable.findMany({
        where: (r, { eq }) => eq(r.securityGroupId, group.id),
      })
      expect(leftover).toEqual([])
    })

    it("ignores attachments on deleted instances", async () => {
      const group = await createGroup()
      await db.execute(
        sql`insert into instance_security_group (instance_id, security_group_id, organization_id) values (${instanceGone}, ${group.id}, ${orgA})`,
      )

      await expect(
        groups("owner").get({ id: group.id }),
      ).resolves.toMatchObject({ attachedCount: 0 })
      await groups("owner").delete({ id: group.id })
      await rejects(groups("owner").get({ id: group.id }), "NOT_FOUND")
    })
  })
})
