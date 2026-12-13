/**
 * The notification router against a real Postgres: which notifications a user
 * sees. Skipped unless TEST_DATABASE_URL points at a migrated database. Creates
 * its own users and notifications and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/notifications/tests
 */
import { sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as NotificationRouterModule from "@/modules/notifications/api/routers/notification"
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
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))

/**
 * - `newcomer`: signed up after every broadcast below was published.
 * - `other`: the recipient of `forOther`.
 */
type Person = "newcomer" | "other"

const DAY = 24 * 60 * 60 * 1000

describe.skipIf(!TEST_DATABASE_URL)("notifications against Postgres", () => {
  const run = randomUUID().slice(0, 8)
  const userId = (person: Person) => `notif-${person}-${run}`
  const joinedAt = new Date()
  const ago = (ms: number) => new Date(joinedAt.getTime() - ms)

  /** Broadcast published a week before `newcomer` joined, never expires. */
  const beforeJoin = randomUUID()
  /** Critical broadcast published just before `newcomer` joined, still active. */
  const criticalBeforeJoin = randomUUID()
  const expired = randomUUID()
  const scheduled = randomUUID()
  const forOther = randomUUID()

  let db: (typeof DbModule)["db"]
  let notificationRouter: (typeof NotificationRouterModule)["notificationRouter"]
  let createCallerFactory: (typeof InitModule)["createCallerFactory"]

  function context(person: Person) {
    const id = userId(person)
    return {
      db,
      headers: new Headers(),
      session: {
        session: { activeOrganizationId: null, userId: id },
        user: {
          createdAt: joinedAt,
          email: `${id}@example.test`,
          id,
          image: null,
          name: id,
        },
      },
    } as never
  }

  const notifications = (person: Person) =>
    createCallerFactory(notificationRouter)(context(person))

  /** Ids this test created that `person` sees, in list order. */
  async function visibleTo(
    person: Person,
    filter: { readOnly?: boolean } = {},
  ) {
    const ours = new Set<string>([
      beforeJoin,
      criticalBeforeJoin,
      expired,
      forOther,
      scheduled,
    ])
    const { items } = await notifications(person).list({
      limit: 100,
      ...filter,
    })
    return items.map((n) => n.id).filter((id) => ours.has(id))
  }

  async function makeNotification(
    id: string,
    values: {
      expiresAt?: Date
      publishedAt: Date
      severity?: "critical" | "info" | "warning"
      userId?: string
    },
  ) {
    await db.execute(sql`
      insert into notification (id, type, title, metadata, severity, published_at, expires_at, user_id)
      values (${id}, 'announcement', ${`notif-${id.slice(0, 8)}`}, '{}'::jsonb,
        ${values.severity ?? "info"}, ${values.publishedAt.toISOString()},
        ${values.expiresAt?.toISOString() ?? null}, ${values.userId ?? null})`)
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ notificationRouter } =
      await import("@/modules/notifications/api/routers/notification"))
    ;({ createCallerFactory } = await import("@/server/api/init"))

    for (const person of ["newcomer", "other"] as const) {
      const id = userId(person)
      await db.execute(
        sql`insert into "user" (id, name, email, created_at) values (${id}, ${id}, ${`${id}@example.test`}, ${joinedAt.toISOString()})`,
      )
    }

    await makeNotification(beforeJoin, {
      publishedAt: ago(7 * DAY),
      severity: "warning",
    })
    await makeNotification(criticalBeforeJoin, {
      expiresAt: new Date(joinedAt.getTime() + DAY),
      publishedAt: ago(60 * 1000),
      severity: "critical",
    })
    await makeNotification(expired, {
      expiresAt: ago(DAY),
      publishedAt: ago(7 * DAY),
      severity: "critical",
    })
    await makeNotification(scheduled, {
      publishedAt: new Date(joinedAt.getTime() + DAY),
    })
    await makeNotification(forOther, {
      publishedAt: ago(DAY),
      userId: userId("other"),
    })
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(
      sql`delete from notification where id in (${beforeJoin}, ${criticalBeforeJoin}, ${expired}, ${scheduled}, ${forOther})`,
    )
    await db.execute(
      sql`delete from "user" where email like ${`%-${run}@example.test`}`,
    )
  })

  it("shows broadcasts published before the user joined", async () => {
    expect(await visibleTo("newcomer")).toEqual([
      criticalBeforeJoin,
      beforeJoin,
    ])
  })

  it("shows an active critical broadcast as the banner to new users", async () => {
    const banner = await notifications("newcomer").banner()
    expect(banner?.id).toBe(criticalBeforeJoin)
  })

  it("keeps notifications addressed to someone else private", async () => {
    expect(await visibleTo("other")).toContain(forOther)
    expect(await visibleTo("newcomer")).not.toContain(forOther)
    await expect(
      notifications("newcomer").markRead({ id: forOther }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("hides expired and scheduled notifications", async () => {
    const visible = await visibleTo("newcomer")
    expect(visible).not.toContain(expired)
    expect(visible).not.toContain(scheduled)
    await expect(
      notifications("newcomer").markRead({ id: expired }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("counts broadcasts from before the user joined as unread", async () => {
    const newcomer = notifications("newcomer")
    const { count } = await newcomer.unreadCount()

    await newcomer.markRead({ id: beforeJoin })
    expect(await newcomer.unreadCount()).toEqual({ count: count - 1 })
    expect(await visibleTo("newcomer", { readOnly: true })).toEqual([
      beforeJoin,
    ])

    await newcomer.markAllRead()
    expect(await newcomer.unreadCount()).toEqual({ count: 0 })
    expect(await visibleTo("newcomer", { readOnly: true })).toEqual([
      criticalBeforeJoin,
      beforeJoin,
    ])
  })
})
