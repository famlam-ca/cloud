import { sql } from "drizzle-orm"
/**
 * VMID reuse against a real Postgres: a deleted instance's VMID is free for a
 * new instance, while two live instances can never share one. Proxmox is a
 * fake with no VMs. Skipped unless TEST_DATABASE_URL points at a migrated
 * database. Creates its own rows and deletes them again.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test \
 *     bunx vp test run src/modules/instances/tests
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import type * as InstanceQueriesModule from "@/modules/instances/queries/instance"
import type * as DbModule from "@/server/db"
import type * as DbUtilsModule from "@/server/db/utils"

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

const range = vi.hoisted(() => {
  const start = 700000 + Math.floor(Math.random() * 90000) * 4
  return [start, start + 3] as [number, number]
})

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: range,
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1, 2_000_000],
    NODE_ENV: "test",
    PROXMOX_NODE: "node",
  },
}))
vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/lib/redis", () => ({ getRedisClient: () => ({}) }))
vi.mock("@/modules/instances/services/firewall", () => ({}))

const ACTIVE_VMID_INDEX = "instance_pveVmid_active_idx"

describe.skipIf(!TEST_DATABASE_URL)("instance VMID reuse", () => {
  const run = randomUUID().slice(0, 8)
  const org = `vmid-org-${run}`
  const [vmid] = range
  const proxmox = {
    cluster: { resources: { $get: async () => [] } },
  } as never

  let db: (typeof DbModule)["db"]
  let getNextVmid: (typeof InstanceQueriesModule)["getNextVmid"]
  let isUniqueConstraintError: (typeof DbUtilsModule)["isUniqueConstraintError"]

  async function makeInstance(id: string, deleted: boolean) {
    await db.execute(sql`
      insert into instance (id, hostname, organization_id, network_id, operating_system_id,
        resource_plan_id, cores, memory, disk, pve_node, pve_vmid, status, deleted_at)
      values (${id}, ${id}, ${org}, ${`net-${run}`}, ${`os-${run}`},
        ${`plan-${run}`}, 1, 512, 10, 'node', ${vmid},
        ${deleted ? "deleted" : "running"}, ${deleted ? sql`now()` : null})`)
  }

  beforeAll(async () => {
    ;({ db } = await import("@/server/db"))
    ;({ getNextVmid } = await import("@/modules/instances/queries/instance"))
    ;({ isUniqueConstraintError } = await import("@/server/db/utils"))

    await db.execute(
      sql`insert into organization (id, name, slug) values (${org}, 'V', ${org})`,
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
  })

  afterAll(async () => {
    if (!db) return
    await db.execute(sql`delete from organization where id = ${org}`)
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

  it("hands out a deleted instance's VMID again and lets a new instance use it", async () => {
    await makeInstance(`vmid-deleted-${run}`, true)

    const next = await db.transaction((tx) => getNextVmid(proxmox, tx))
    expect(next).toBe(vmid)

    await expect(
      makeInstance(`vmid-live-${run}`, false),
    ).resolves.toBeUndefined()
  })

  it("never lets two live instances share a VMID", async () => {
    const error = await makeInstance(`vmid-clash-${run}`, false).catch(
      (error: unknown) => error,
    )
    expect(isUniqueConstraintError(error, ACTIVE_VMID_INDEX)).toBe(true)
  })

  it("skips a VMID a live instance holds", async () => {
    const next = await db.transaction((tx) => getNextVmid(proxmox, tx))
    expect(next).toBe(vmid + 1)
  })
})
