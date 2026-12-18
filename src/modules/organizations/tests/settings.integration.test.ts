import { sql } from "drizzle-orm"
/**
 * Organization settings (`organization.update`, `organization.delete`,
 * `organization.deletionBlockers`) and
 * the account page (`account.me`) against a real Postgres. Skipped unless
 * TEST_DATABASE_URL points at a migrated database. Creates its own
 * organizations and users and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/organizations/tests
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as AccountModule from "@/modules/account/api/routers/account"
import type * as OrganizationModule from "@/modules/organizations/api/routers/organization"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    OAUTH_DISCOVERY_URL:
      "https://auth.example.test/application/o/hhn/.well-known/openid-configuration",
  },
}))
const { setActiveOrganization } = vi.hoisted(() => ({
  setActiveOrganization: vi.fn(async () => ({})),
}))
vi.mock("@/server/auth", () => ({ auth: { api: { setActiveOrganization } } }))
const { detachDeleteInstanceJob } = vi.hoisted(() => ({
  detachDeleteInstanceJob: vi.fn(async () => {}),
}))
vi.mock("@/modules/instances/queues/delete-instance-queue", () => ({
  detachDeleteInstanceJob,
}))
vi.mock("@/lib/redis", () => ({
  getRedisClient: () => ({ del: async () => 0 }),
}))

type Person = "admin" | "member" | "outsider" | "owner"

describe.skipIf(!TEST_DATABASE_URL)(
  "organization settings against Postgres",
  () => {
    const run = randomUUID().slice(0, 8)
    const orgA = `set-org-a-${run}`
    const orgB = `set-org-b-${run}`
    const orgC = `set-org-c-${run}`
    const vmidBase = 800000 + Math.floor(Math.random() * 90000)
    const userId = (person: Person) => `set-${person}-${run}`
    const memberId = (person: Person, organizationId: string) =>
      `m-${userId(person)}-${organizationId}`

    let db: (typeof DbModule)["db"]
    let accountRouter: (typeof AccountModule)["accountRouter"]
    let organizationRouter: (typeof OrganizationModule)["organizationRouter"]
    let createCallerFactory: (typeof InitModule)["createCallerFactory"]

    function context(person: Person, organizationId: string) {
      const id = userId(person)
      return {
        db,
        headers: new Headers(),
        session: {
          session: { activeOrganizationId: organizationId, userId: id },
          user: { email: `${id}@example.test`, id, image: null, name: id },
        },
      } as never
    }

    const org = (person: Person, organizationId = orgA) =>
      createCallerFactory(organizationRouter)(context(person, organizationId))
    const account = (person: Person) =>
      createCallerFactory(accountRouter)(context(person, orgA))

    async function makeUser(person: Person) {
      const id = userId(person)
      await db.execute(
        sql`insert into "user" (id, name, email) values (${id}, ${id}, ${`${id}@example.test`})`,
      )
    }

    async function join(person: Person, organizationId: string, role: string) {
      await db.execute(
        sql`insert into member (id, organization_id, user_id, role) values (${memberId(person, organizationId)}, ${organizationId}, ${userId(person)}, ${role})`,
      )
    }

    /** An instance of org A whose deletion was requested. */
    async function makeDeletedInstance(
      name: string,
      n: number,
      status: string,
    ) {
      await db.execute(sql`
        insert into instance (id, hostname, organization_id, network_id, operating_system_id,
          resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status, deleted_at)
        values (${`${name}-${run}`}, ${name}, ${orgA}, ${`net-${run}`}, ${`os-${run}`},
          ${`plan-${run}`}, 1, 512, 10, 'node', ${vmidBase + n}, ${status}, now())`)
      await db.execute(sql`
        insert into ip_allocation (id, instance_id, network_id, gateway, ip_address)
        values (${`ip-${name}-${run}`}, ${`${name}-${run}`}, ${`net-${run}`}, '10.0.0.1', ${`10.0.0.${n + 1}`})`)
    }

    async function override(
      person: Person,
      permission: string,
      effect: "allow" | "deny",
    ) {
      const id = randomUUID()
      await db.execute(
        sql`insert into access_override (id, member_id, permission, effect) values (${id}, ${memberId(person, orgA)}, ${permission}, ${effect})`,
      )
      return async () => {
        await db.execute(sql`delete from access_override where id = ${id}`)
      }
    }

    beforeAll(async () => {
      ;({ db } = await import("@/server/db"))
      ;({ accountRouter } =
        await import("@/modules/account/api/routers/account"))
      ;({ organizationRouter } =
        await import("@/modules/organizations/api/routers/organization"))
      ;({ createCallerFactory } = await import("@/server/api/init"))

      await db.execute(
        sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB}), (${orgC}, 'C', ${orgC})`,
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
        values (${`os-${run}`}, 'os', ${`os-${run}`}, ${vmidBase}, ${`rel-${run}`}, 'active')`)
      await db.execute(sql`insert into resource_plan (id, name, slug, description, cores, memory, disk, status)
        values (${`plan-${run}`}, 'p', ${`plan-${run}`}, 'd', 1, 512, 10, 'active')`)
      for (const person of ["owner", "admin", "member", "outsider"] as const) {
        await makeUser(person)
      }
      await join("owner", orgA, "owner")
      await join("admin", orgA, "admin")
      await join("member", orgA, "member")
      await join("outsider", orgB, "owner")
      await db.execute(
        sql`update "user" set default_organization_id = ${orgA} where id = ${userId("owner")}`,
      )
    })

    afterAll(async () => {
      if (!db) return
      await db.execute(
        sql`delete from activity where reference_id in (${orgA}, ${orgB}, ${orgC})`,
      )
      await db.execute(
        sql`delete from organization where id in (${orgA}, ${orgB}, ${orgC})`,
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

    describe("update", () => {
      it("lets owners and admins rename the org and logs it", async () => {
        const updated = await org("admin").update({ id: orgA, name: "Renamed" })
        expect(updated).toMatchObject({ id: orgA, name: "Renamed", slug: orgA })

        const [entry] = await db.execute(
          sql`select metadata from activity where reference_id = ${orgA} and type = 'organization_renamed'`,
        )
        expect(entry?.metadata).toEqual({ from: "A", to: "Renamed" })

        await org("owner").update({ id: orgA, name: "A" })
      })

      it("sets and clears the logo, and only accepts https URLs", async () => {
        const set = await org("owner").update({
          id: orgA,
          logo: "https://cdn.example.test/logo.png",
        })
        expect(set.logo).toBe("https://cdn.example.test/logo.png")
        expect(
          (await org("owner").update({ id: orgA, logo: "" })).logo,
        ).toBeNull()

        await expect(
          org("owner").update({ id: orgA, logo: "http://insecure.test/x.png" }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" })
        await expect(
          org("owner").update({ id: orgA, name: "   " }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" })
      })

      it("forbids members without organization:update", async () => {
        await expect(
          org("member").update({ id: orgA, name: "Nope" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" })
      })

      it("honours allow and deny overrides", async () => {
        const removeAllow = await override(
          "member",
          "organization:update",
          "allow",
        )
        await expect(
          org("member").update({ id: orgA, name: "By member" }),
        ).resolves.toMatchObject({ name: "By member" })
        await removeAllow()

        const removeDeny = await override(
          "admin",
          "organization:update",
          "deny",
        )
        await expect(
          org("admin").update({ id: orgA, name: "Denied" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" })
        await removeDeny()

        await org("owner").update({ id: orgA, name: "A" })
      })

      it("hides other organizations", async () => {
        await expect(
          org("outsider", orgB).update({ id: orgA, name: "Hijacked" }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" })
        // Even with orgA as the active org in the session.
        await expect(
          org("outsider", orgA).update({ id: orgA, name: "Hijacked" }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" })
      })
    })

    describe("deletionBlockers", () => {
      it("lists members who have no other organization", async () => {
        const blockers = await org("owner").deletionBlockers()
        expect(blockers.activeInstanceCount).toBe(0)
        expect(blockers.isActorDefault).toBe(true)
        expect(blockers.strandedMembers.map((m) => m.id).sort()).toEqual(
          (["admin", "member", "owner"] as const).map(userId).sort(),
        )
      })

      it("forbids members without organization:delete", async () => {
        await expect(org("member").deletionBlockers()).rejects.toMatchObject({
          code: "FORBIDDEN",
        })
      })

      it("respects a deny override on organization:delete", async () => {
        const removeDeny = await override(
          "admin",
          "organization:delete",
          "deny",
        )
        await expect(org("admin").deletionBlockers()).rejects.toMatchObject({
          code: "FORBIDDEN",
        })
        await removeDeny()
      })

      it("only reports on the caller's own organization", async () => {
        // A session pointing at an org the caller is not in falls back to one
        // they are in (orgB), so nothing about orgA comes back.
        const blockers = await org("outsider", orgA).deletionBlockers()
        expect(blockers.strandedMembers.map((m) => m.id)).toEqual([
          userId("outsider"),
        ])
      })
    })

    describe("delete", () => {
      it("forbids members, hides the org from outsiders", async () => {
        await expect(org("member").delete({ id: orgA })).rejects.toMatchObject({
          code: "FORBIDDEN",
        })
        await expect(
          org("outsider", orgB).delete({ id: orgA }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" })
      })

      it("refuses to delete the caller's default organization", async () => {
        await expect(org("owner").delete({ id: orgA })).rejects.toMatchObject({
          code: "CONFLICT",
          message: expect.stringMatching(/default organization/),
        })
      })

      it("refuses while a member would be left without an organization", async () => {
        await expect(org("admin").delete({ id: orgA })).rejects.toMatchObject({
          code: "CONFLICT",
          message: expect.stringMatching(/without an organization/),
        })
      })

      it("respects a deny override on organization:delete", async () => {
        // Owners can never be locked out; admins can.
        const removeDeny = await override(
          "admin",
          "organization:delete",
          "deny",
        )
        await expect(org("admin").delete({ id: orgA })).rejects.toMatchObject({
          code: "FORBIDDEN",
        })
        await removeDeny()
      })

      it("deletes once everyone has somewhere else to go, and re-points defaults", async () => {
        for (const person of ["owner", "admin", "member"] as const) {
          await join(person, orgC, "member")
        }
        await org("owner").setDefault({ organizationId: orgC })
        await db.execute(
          sql`update "user" set default_organization_id = ${orgA} where id = ${userId("admin")}`,
        )
        setActiveOrganization.mockClear()

        await makeDeletedInstance("pending", 1, "pending_deletion")
        await makeDeletedInstance("failed", 2, "failed")
        await makeDeletedInstance("done", 3, "deleted")

        // Nothing is deleted while the cleanup can't be queued.
        detachDeleteInstanceJob.mockRejectedValueOnce(new Error("Redis down"))
        await expect(org("owner").delete({ id: orgA })).rejects.toThrow()
        await expect(org("owner").get()).resolves.toMatchObject({ id: orgA })
        detachDeleteInstanceJob.mockClear()

        await expect(org("owner").delete({ id: orgA })).resolves.toEqual({
          id: orgA,
          name: "A",
        })

        // Instances still being deleted keep a job that can finish alone.
        expect(detachDeleteInstanceJob).toHaveBeenCalledTimes(2)
        for (const [name, n] of [
          ["pending", 1],
          ["failed", 2],
        ] as const) {
          expect(detachDeleteInstanceJob).toHaveBeenCalledWith({
            detached: {
              hostname: name,
              ipAllocationIds: [`ip-${name}-${run}`],
              organizationId: orgA,
              pveVmid: vmidBase + n,
            },
            instanceId: `${name}-${run}`,
          })
        }

        // The caller's session moves to their default straight away.
        expect(setActiveOrganization).toHaveBeenCalledWith(
          expect.objectContaining({ body: { organizationId: orgC } }),
        )

        const [admin] = await db.execute(
          sql`select default_organization_id from "user" where id = ${userId("admin")}`,
        )
        expect(admin?.default_organization_id).toBe(orgC)

        const [entry] = await db.execute(
          sql`select organization_id, metadata from activity where reference_id = ${orgA} and type = 'organization_deleted'`,
        )
        expect(entry).toMatchObject({
          metadata: { name: "A" },
          organization_id: null,
        })
      })

      it("falls back to an organization the user is still in", async () => {
        // The member's session still points at the deleted org, which the
        // server can not reach to update.
        await expect(org("member", orgA).get()).resolves.toMatchObject({
          id: orgC,
        })
      })
    })

    describe("account.me", () => {
      it("returns only the caller's own memberships", async () => {
        const me = await account("outsider").me()
        expect(me.user.id).toBe(userId("outsider"))
        expect(me.user.isPlatformAdmin).toBe(false)
        expect(me.memberships.map((m) => m.id)).toEqual([orgB])
        expect(me.memberships[0]?.role).toBe("Owner")
        expect(me.directoryUrl).toBe("https://auth.example.test/if/user/")
      })
    })
  },
)
