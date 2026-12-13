import { sql } from "drizzle-orm"
/**
 * `invitation.searchUsers` (the invite dialog's autocomplete) against a real
 * Postgres. Skipped unless TEST_DATABASE_URL points at a migrated database.
 * Creates its own organizations and users and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/invitations/tests
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as InvitationModule from "@/modules/invitations/api/routers/invitation"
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
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({
  getRedisClient: () => ({ del: async () => 0 }),
}))

type Person =
  | "admin"
  | "alice"
  | "banned"
  | "bob"
  | "invited"
  | "member"
  | "outsider"
  | "owner"

describe.skipIf(!TEST_DATABASE_URL)(
  "invitation.searchUsers against Postgres",
  () => {
    const run = randomUUID().slice(0, 8)
    const orgA = `srch-org-a-${run}`
    const orgB = `srch-org-b-${run}`
    const userId = (person: string) => `srch-${person}-${run}`
    const email = (person: string) => `${userId(person)}@example.test`
    // Capitalised name plus the run id, so a search for `run` only ever
    // matches this run's users.
    const name = (person: string) =>
      `${person[0]?.toUpperCase()}${person.slice(1)} ${run}`
    const memberId = (person: Person, organizationId: string) =>
      `m-${userId(person)}-${organizationId}`

    let db: (typeof DbModule)["db"]
    let invitationRouter: (typeof InvitationModule)["invitationRouter"]
    let createCallerFactory: (typeof InitModule)["createCallerFactory"]

    function as(person: Person, organizationId = orgA) {
      const id = userId(person)
      return createCallerFactory(invitationRouter)({
        db,
        headers: new Headers(),
        session: {
          session: { activeOrganizationId: organizationId, userId: id },
          user: { email: email(person), id, image: null, name: name(person) },
        },
      } as never)
    }

    const emails = async (
      query: string,
      person: Person = "admin",
      organizationId = orgA,
    ) =>
      (await as(person, organizationId).searchUsers({ query })).map(
        (u) => u.email,
      )

    async function makeUser(person: string) {
      await db.execute(
        sql`insert into "user" (id, name, email) values (${userId(person)}, ${name(person)}, ${email(person)})`,
      )
    }

    async function join(person: Person, organizationId: string, role: string) {
      await db.execute(
        sql`insert into member (id, organization_id, user_id, role) values (${memberId(person, organizationId)}, ${organizationId}, ${userId(person)}, ${role})`,
      )
    }

    async function invite(
      person: Person,
      organizationId: string,
      expires = "now() + interval '1 day'",
    ) {
      await db.execute(
        sql`insert into invitation (id, organization_id, email, inviter_id, role, expires_at) values (${randomUUID()}, ${organizationId}, ${email(person).toUpperCase()}, ${userId("owner")}, 'member', ${sql.raw(expires)})`,
      )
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
      ;({ invitationRouter } =
        await import("@/modules/invitations/api/routers/invitation"))
      ;({ createCallerFactory } = await import("@/server/api/init"))

      await db.execute(
        sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
      )
      for (const person of [
        "owner",
        "admin",
        "member",
        "outsider",
        "alice",
        "bob",
        "banned",
        "invited",
      ] as const) {
        await makeUser(person)
      }
      await join("owner", orgA, "owner")
      await join("admin", orgA, "admin")
      await join("member", orgA, "member")
      await join("outsider", orgB, "owner")
      await db.execute(
        sql`update "user" set banned = true where id = ${userId("banned")}`,
      )
      // Pending in A: hidden there. Pending in B only: still suggested in A.
      await invite("invited", orgA)
      await invite("alice", orgB)
      // Expired invitations don't hide anyone.
      await invite("bob", orgA, "now() - interval '1 minute'")
    })

    afterAll(async () => {
      if (!db) return
      await db.execute(
        sql`delete from organization where id in (${orgA}, ${orgB})`,
      )
      await db.execute(
        sql`delete from "user" where email like ${`%-${run}@example.test`}`,
      )
    })

    it("suggests only people who can still be invited", async () => {
      // Not members, not banned, no pending invitation to this org.
      expect(await emails(run)).toEqual([
        email("alice"),
        email("bob"),
        email("outsider"),
      ])
    })

    it("matches name or email, ignoring case", async () => {
      expect(await emails(`ALICE ${run}`)).toEqual([email("alice")])
      expect(await emails(email("bob").toUpperCase())).toEqual([email("bob")])
    })

    it("ranks prefix matches first", async () => {
      // "Acarol <run>" sorts first by name but only contains the query;
      // "Carol <run>" starts with it.
      await makeUser("acarol")
      await makeUser("carol")
      try {
        expect(await emails(`carol ${run}`)).toEqual([
          email("carol"),
          email("acarol"),
        ])
      } finally {
        await db.execute(
          sql`delete from "user" where id in (${userId("acarol")}, ${userId("carol")})`,
        )
      }
    })

    it("treats LIKE wildcards literally", async () => {
      expect(await emails(`%${run}`)).toEqual([])
      expect(await emails(`_lice ${run}`)).toEqual([])
    })

    it("caps the number of suggestions", async () => {
      const extra = Array.from({ length: 10 }, (_, i) => `extra${i}`)
      for (const person of extra) await makeUser(person)
      try {
        expect(await emails(run)).toHaveLength(8)
      } finally {
        await db.execute(
          sql`delete from "user" where email like ${`srch-extra%-${run}@example.test`}`,
        )
      }
    })

    it("rejects queries that are too short to be useful", async () => {
      await expect(emails("a")).rejects.toMatchObject({ code: "BAD_REQUEST" })
    })

    it("requires access:invite, honouring allow and deny overrides", async () => {
      await expect(emails(run, "member")).rejects.toMatchObject({
        code: "FORBIDDEN",
      })

      const removeRead = await override("member", "access:read", "allow")
      const removeInvite = await override("member", "access:invite", "allow")
      expect(await emails(run, "member")).toHaveLength(3)
      await removeInvite()
      await removeRead()

      const removeDeny = await override("admin", "access:invite", "deny")
      await expect(emails(run)).rejects.toMatchObject({ code: "FORBIDDEN" })
      await removeDeny()
    })

    it("is scoped to the caller's organization", async () => {
      // Outsider owns B: A's members are candidates there, B's are not, and
      // alice's pending invitation to B hides her.
      expect(await emails(run, "outsider", orgB)).toEqual([
        email("admin"),
        email("bob"),
        email("invited"),
        email("member"),
        email("owner"),
      ])
      // Not a member of A: with A as the active org, the session falls back
      // to B, so the result is B's, never A's.
      expect(await emails(run, "outsider", orgA)).toEqual(
        await emails(run, "outsider", orgB),
      )
    })
  },
)
