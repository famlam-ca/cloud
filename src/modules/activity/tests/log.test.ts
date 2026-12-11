import { describe, expect, it, vi } from "vite-plus/test"

import {
  activityActorName,
  activityDayLabel,
  activityInstanceHostname,
  activityLogInput,
  activityLogSearch,
  activityText,
  defaultActivityLogParams,
  groupActivityByDay,
  parseActivityLogParams,
} from "../helpers/log"

// The activity registry pulls in instance schemas, which read env on import.
vi.mock("@/env", () => ({
  env: {
    NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE: [1, 1_000_000],
    NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [1_000_000, 2_000_000],
  },
}))

describe("activity log URL params", () => {
  it("parses known values and ignores junk", () => {
    expect(
      parseActivityLogParams({
        category: "ssh_key",
        mine: "1",
        page: "3",
        size: "50",
      }),
    ).toEqual({ category: "ssh_key", onlyMine: true, page: 3, pageSize: 50 })
    expect(
      parseActivityLogParams({
        category: "platform",
        mine: "yes",
        page: "-2",
        size: "33",
      }),
    ).toEqual(defaultActivityLogParams)
    expect(parseActivityLogParams({ page: "1.5", size: "1000" })).toEqual(
      defaultActivityLogParams,
    )
    expect(
      parseActivityLogParams({ category: ["user", "instance"] }).category,
    ).toBe("user")
  })

  it("round-trips through the URL and leaves defaults out", () => {
    const params = {
      category: "instance" as const,
      onlyMine: true,
      page: 4,
      pageSize: 10,
    }
    const search = activityLogSearch(params)
    expect(search).toBe("?category=instance&mine=1&page=4&size=10")
    expect(
      parseActivityLogParams(
        Object.fromEntries(new URLSearchParams(search.slice(1))),
      ),
    ).toEqual(params)
    expect(activityLogSearch(defaultActivityLogParams)).toBe("")
  })

  it("leaves unset filters out of the query input", () => {
    expect(activityLogInput(defaultActivityLogParams)).toEqual({
      page: 1,
      pageSize: defaultActivityLogParams.pageSize,
    })
  })
})

describe("activity log display", () => {
  it("falls back to the type when metadata no longer parses", () => {
    expect(activityText({ metadata: {}, type: "api_key_created" })).toBe(
      "Api key created",
    )
    expect(
      activityText({ metadata: { keyName: "ci" }, type: "api_key_created" }),
    ).toBe("Created API key ci")
  })

  it("names the actor", () => {
    const snapshot = { email: "a@x", id: "u1", image: null, name: "Ada" }
    const user = {
      actorId: "u1",
      actorSnapshot: snapshot,
      actorType: "user" as const,
    }
    expect(activityActorName(user)).toBe("Ada")
    expect(activityActorName(user, "u1")).toBe("You")
    expect(
      activityActorName({
        actorId: null,
        actorSnapshot: null,
        actorType: "system",
      }),
    ).toBe("System")
  })

  it("groups consecutive entries by local day", () => {
    const at = (iso: string) => ({ timestamp: new Date(iso) })
    const groups = groupActivityByDay([
      at("2026-03-02T18:00:00"),
      at("2026-03-02T08:00:00"),
      at("2026-03-01T23:00:00"),
    ])
    expect(groups.map((g) => [g.key, g.items.length])).toEqual([
      ["2026-03-02", 2],
      ["2026-03-01", 1],
    ])
  })

  it("labels days relative to now", () => {
    const now = new Date("2026-03-02T12:00:00")
    expect(activityDayLabel(new Date("2026-03-02T01:00:00"), now)).toBe("Today")
    expect(activityDayLabel(new Date("2026-03-01T23:00:00"), now)).toBe(
      "Yesterday",
    )
    expect(activityDayLabel(new Date("2026-02-20T10:00:00"), now)).toBe(
      "Friday, February 20",
    )
    expect(activityDayLabel(new Date("2025-12-31T10:00:00"), now)).toBe(
      "December 31, 2025",
    )
  })

  it("reads the instance hostname from metadata when present", () => {
    expect(
      activityInstanceHostname({
        metadata: { instance: { hostname: "web-01", id: "i1" } },
      }),
    ).toBe("web-01")
    expect(activityInstanceHostname({ metadata: {} })).toBeNull()
    expect(activityInstanceHostname({ metadata: null })).toBeNull()
    expect(
      activityInstanceHostname({ metadata: { instance: "web-01" } }),
    ).toBeNull()
  })
})
