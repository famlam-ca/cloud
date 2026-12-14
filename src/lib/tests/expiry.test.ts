import { TRPCError } from "@trpc/server"
import { describe, expect, it } from "vite-plus/test"

import { expiresInSeconds } from "@/lib/expiry"

const DAY = 24 * 60 * 60
const now = new Date("2026-12-13T12:00:00Z")
const after = (seconds: number) => new Date(now.getTime() + seconds * 1000)

describe("expiresInSeconds", () => {
  it("means never when nothing is set", () => {
    expect(expiresInSeconds({}, { maxDays: 365 }, now)).toBeUndefined()
    expect(
      expiresInSeconds(
        { expiresAt: null, expiresInDays: null },
        { maxDays: 365 },
        now,
      ),
    ).toBeUndefined()
  })

  it("converts expiresAt to seconds from now", () => {
    expect(
      expiresInSeconds({ expiresAt: after(7 * DAY) }, { maxDays: 365 }, now),
    ).toBe(7 * DAY)
  })

  it("still accepts the old expiresInDays, but prefers expiresAt", () => {
    expect(expiresInSeconds({ expiresInDays: 30 }, { maxDays: 365 }, now)).toBe(
      30 * DAY,
    )
    expect(
      expiresInSeconds(
        { expiresAt: after(DAY), expiresInDays: 30 },
        { maxDays: 365 },
        now,
      ),
    ).toBe(DAY)
  })

  it("clamps a slightly stale minimum and a leap-year maximum", () => {
    const bounds = { maxDays: 365, minDays: 1 }
    expect(expiresInSeconds({ expiresAt: after(DAY - 600) }, bounds, now)).toBe(
      DAY,
    )
    expect(expiresInSeconds({ expiresAt: after(366 * DAY) }, bounds, now)).toBe(
      365 * DAY,
    )
  })

  it("rejects past dates and dates well outside the range", () => {
    const reject = (expiresAt: Date, minDays?: number) =>
      expect(() =>
        expiresInSeconds({ expiresAt }, { maxDays: 365, minDays }, now),
      ).toThrow(TRPCError)

    reject(after(-60))
    reject(after(-600), 1)
    reject(after(DAY / 2), 1)
    reject(after(368 * DAY))
  })
})
