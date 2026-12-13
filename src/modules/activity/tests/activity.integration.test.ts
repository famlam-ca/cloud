import { sql } from "drizzle-orm"
/**
 * The org activity log (`activity.list` / `activity.get`) against a real
 * Postgres. Skipped unless TEST_DATABASE_URL points at a migrated database.
 * Creates its own organizations, users and entries and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/activity/tests
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as ActivityModule from "@/modules/activity/api/routers/activity"
import type { ActivityCategory } from "@/modules/activity/schemas/activity"
import type * as InitModule from "@/server/api/init"
import type * as DbModule from "@/server/db"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 2_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))

type Person = "auditor" | "member" | "outsider"

describe.skipIf(!TEST_DATABASE_URL)("activity log against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const orgA = `act-org-a-${run}`
  const orgB = `act-org-b-${run}`
  const userId = (person: Person) => `act-${person}-${run}`

  let db: (typeof DbModule)["db"]
  let activityRouter: (typeof ActivityModule)["activityRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]

  function as(person: Person, organizationId = orgA) {
    const id = userId(person)
    return createCallerFactory(activityRouter)({
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: organizationId, userId: id },
        user: { email: `${id}@example.test`, id, image: null, name: id },
      },
    } as never)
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
      sql`insert into member (id, organization_id, user_id, role) values (${`m-${id}`}, ${organizationId}, ${id}, ${role})`,
    )
  }

  /** Inserts an entry with an exact timestamp (microseconds included). */
  async function addEntry(
    actor: Person,
    referenceType: ActivityCategory,
    timestamp: string,
    organizationId = orgA,
  ) {
    const id = randomUUID()
    await db.execute(sql`
      insert into activity (id, actor_id, actor_snapshot, actor_type, channel, metadata,
        organization_id, reference_id, reference_type, timestamp, type)
      values (${id}, ${userId(actor)}, ${JSON.stringify({ email: "x@example.test", id: userId(actor), image: null, name: actor })}::jsonb,
        'user', 'api', '{}'::jsonb, ${organizationId}, 'ref', ${referenceType}, ${timestamp}::timestamp,
        ${referenceType === "ssh_key" ? "ssh_key_imported" : "instance_updated"})`)
    return id
  }

  /** Follows `list` cursors (the overview card's infinite scroll) to the end. */
  async function scroll(person: Person, limit: number) {
    const ids: string[] = []
    let cursor: { id: string; timestamp: Date } | null | undefined
    for (let page = 0; page < 50; page++) {
      const result = await as(person).list({
        cursor,
        limit,
        scope: "organization",
      })
      ids.push(...result.items.map((item) => item.id))
      cursor = result.nextCursor
      if (!cursor) return ids
    }
    throw new Error("pagination did not terminate")
  }

  /** Reads every `listPage` page (the activity log) and returns the ids in order. */
  async function collect(
    person: Person,
    filters: { category?: ActivityCategory; onlyMine?: boolean } = {},
    pageSize = 2,
  ) {
    const ids: string[] = []
    for (let page = 1; page <= 50; page++) {
      const result = await as(person).listPage({ ...filters, page, pageSize })
      ids.push(...result.items.map((item) => item.id))
      if (result.page >= result.pageCount) return ids
    }
    throw new Error("pagination did not terminate")
  }

  const entries = {} as Record<
    "auditorInstance" | "auditorSsh" | "memberA" | "memberB" | "memberC",
    string
  >

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ activityRouter } =
      await import("@/modules/activity/api/routers/activity"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${orgA}, 'A', ${orgA}), (${orgB}, 'B', ${orgB})`,
    )
    // Owners hold audit:read; plain members only see their own entries.
    await makePerson("auditor", orgA, "owner")
    await makePerson("member", orgA, "member")
    await makePerson("outsider", orgB, "owner")

    // Three of these share one millisecond, so a page boundary falls inside it.
    entries.memberA = await addEntry(
      "member",
      "instance",
      "2026-01-01 12:00:00.123900",
    )
    entries.memberB = await addEntry(
      "member",
      "instance",
      "2026-01-01 12:00:00.123500",
    )
    entries.memberC = await addEntry(
      "member",
      "ssh_key",
      "2026-01-01 12:00:00.123100",
    )
    entries.auditorSsh = await addEntry(
      "auditor",
      "ssh_key",
      "2026-01-01 11:00:00",
    )
    entries.auditorInstance = await addEntry(
      "auditor",
      "instance",
      "2026-01-01 10:00:00",
    )
    await addEntry("outsider", "instance", "2026-01-01 12:30:00", orgB)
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
  })

  it("scrolls through every entry once, newest first, across same-millisecond timestamps", async () => {
    const all = [
      entries.memberA,
      entries.memberB,
      entries.memberC,
      entries.auditorSsh,
      entries.auditorInstance,
    ]
    expect(await scroll("auditor", 1)).toEqual(all)
    expect(await scroll("auditor", 2)).toEqual(all)
    expect(await collect("auditor", {}, 1)).toEqual(all)
    expect(await collect("auditor", {}, 2)).toEqual(all)
  })

  it("reports totals and clamps pages past the end", async () => {
    const first = await as("auditor").listPage({ page: 1, pageSize: 2 })
    expect(first).toMatchObject({ page: 1, pageCount: 3, total: 5 })
    expect(first.items.map((item) => item.id)).toEqual([
      entries.memberA,
      entries.memberB,
    ])

    const past = await as("auditor").listPage({ page: 99, pageSize: 2 })
    expect(past).toMatchObject({ page: 3, pageCount: 3, total: 5 })
    expect(past.items.map((item) => item.id)).toEqual([entries.auditorInstance])

    const empty = await as("auditor").listPage({
      category: "organization",
      page: 4,
      pageSize: 2,
    })
    expect(empty).toMatchObject({ items: [], page: 1, pageCount: 1, total: 0 })
  })

  it("filters by category", async () => {
    expect(await collect("auditor", { category: "ssh_key" })).toEqual([
      entries.memberC,
      entries.auditorSsh,
    ])
    expect(await collect("auditor", { category: "organization" })).toEqual([])
  })

  it("narrows an auditor's view to their own entries", async () => {
    expect(await collect("auditor", { onlyMine: true })).toEqual([
      entries.auditorSsh,
      entries.auditorInstance,
    ])
    expect(
      await collect("auditor", { category: "instance", onlyMine: true }),
    ).toEqual([entries.auditorInstance])
  })

  it("only ever shows plain members their own entries, whatever the filters", async () => {
    expect(await collect("member")).toEqual([
      entries.memberA,
      entries.memberB,
      entries.memberC,
    ])
    expect(await collect("member", { onlyMine: false })).toHaveLength(3)
    expect(await collect("member", { category: "ssh_key" })).toEqual([
      entries.memberC,
    ])
    await expect(
      as("member").get({ id: entries.auditorSsh }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("keeps organizations apart", async () => {
    const outsider = await as("outsider", orgB).listPage({
      page: 1,
      pageSize: 100,
    })
    expect(outsider.total).toBe(1)
    await expect(
      as("outsider", orgB).get({ id: entries.memberA }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    // Not a member of org A at all: a session pointing there falls back to
    // the outsider's own org and shows nothing of A.
    const fallback = await as("outsider", orgA).listPage({
      page: 1,
      pageSize: 100,
    })
    expect(fallback.items.map((i) => i.id)).toEqual(
      outsider.items.map((i) => i.id),
    )
  })
})
