import { describe, expect, it } from "vite-plus/test"

import {
  clampToRange,
  formatDateTime,
  fromNativeInput,
  parseNaturalDate,
  rangeIssue,
  toNativeInput,
} from "@/helpers/natural-date"

// Sunday, 13 Dec 2026, 16:41:39 local time.
const now = new Date(2026, 11, 13, 16, 41, 39, 500)

describe("parseNaturalDate", () => {
  it.each([
    ["1 week", new Date(2026, 11, 20, 16, 41)],
    ["in 3 months", new Date(2027, 2, 13, 16, 41)],
    ["2d", new Date(2026, 11, 15, 16, 41)],
    ["in 2 hours", new Date(2026, 11, 13, 18, 41)],
    ["tomorrow 9am", new Date(2026, 11, 14, 9, 0)],
    ["friday 5pm", new Date(2026, 11, 18, 17, 0)],
  ])("reads %j", (text, expected) => {
    expect(parseNaturalDate(text, now)).toEqual(expected)
  })

  it("drops seconds", () => {
    expect(parseNaturalDate("in 1 hour", now)?.getSeconds()).toBe(0)
    expect(parseNaturalDate("in 1 hour", now)?.getMilliseconds()).toBe(0)
  })

  it("returns null for empty or unreadable text", () => {
    expect(parseNaturalDate("", now)).toBeNull()
    expect(parseNaturalDate("   ", now)).toBeNull()
    expect(parseNaturalDate("whenever", now)).toBeNull()
  })

  it("reads back what it displays", () => {
    const date = new Date(2027, 2, 13, 16, 41)
    expect(parseNaturalDate(formatDateTime(date), now)).toEqual(date)
  })
})

describe("rangeIssue", () => {
  const min = new Date(2026, 11, 13, 12, 0, 30)
  const max = new Date(2026, 11, 20)

  it("accepts dates inside the range, including the minute of min", () => {
    expect(rangeIssue(new Date(2026, 11, 13, 12, 0), { max, min })).toBeNull()
    expect(rangeIssue(max, { max, min })).toBeNull()
  })

  it("flags the side a date falls out of", () => {
    expect(rangeIssue(new Date(2026, 11, 13, 11, 59), { min })).toBe("early")
    expect(rangeIssue(new Date(2026, 11, 21), { max })).toBe("late")
  })
})

describe("clampToRange", () => {
  it("moves early dates to the first whole minute at or after min", () => {
    const min = new Date(2026, 11, 13, 12, 0, 30)
    expect(clampToRange(new Date(2026, 11, 13, 9, 0), { min })).toEqual(
      new Date(2026, 11, 13, 12, 1),
    )
  })

  it("moves late dates to max and leaves the rest alone", () => {
    const max = new Date(2026, 11, 20, 8, 30)
    expect(clampToRange(new Date(2026, 11, 21), { max })).toEqual(max)
    expect(clampToRange(now, { max })).toBe(now)
  })
})

describe("native input conversion", () => {
  it("round-trips local time", () => {
    const date = new Date(2026, 11, 24, 14, 5)
    expect(toNativeInput(date)).toBe("2026-12-24T14:05")
    expect(fromNativeInput("2026-12-24T14:05")).toEqual(date)
  })

  it("treats empty and invalid values as no date", () => {
    expect(toNativeInput(null)).toBe("")
    expect(toNativeInput(new Date(Number.NaN))).toBe("")
    expect(fromNativeInput("")).toBeNull()
    expect(fromNativeInput("nope")).toBeNull()
  })
})
