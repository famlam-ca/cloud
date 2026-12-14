import * as chrono from "chrono-node"
import { addMinutes, format, isAfter, isBefore, startOfMinute } from "date-fns"

export const DATE_TIME_FORMAT = "PPp"
const NATIVE_FORMAT = "yyyy-MM-dd'T'HH:mm"

/**
 * Parses things like "tomorrow 9am", "in 2 weeks", "3 months", "friday 5pm"
 * or "Dec 24, 2026, 2:00 PM". Ambiguous dates resolve forward ("friday" is
 * the next one). Seconds are dropped. `null` when nothing was recognised.
 */
export function parseNaturalDate(text: string, now = new Date()) {
  if (!text.trim()) return null
  const parsed = chrono.parseDate(text, now, { forwardDate: true })
  return parsed ? startOfMinute(parsed) : null
}

export function formatDateTime(date: Date | null | undefined) {
  return date ? format(date, DATE_TIME_FORMAT) : ""
}

export type DateRange = { max?: Date; min?: Date }

export function rangeIssue(date: Date, { max, min }: DateRange) {
  if (min && isBefore(date, startOfMinute(min))) return "early" as const
  if (max && isAfter(date, max)) return "late" as const
  return null
}

export function clampToRange(date: Date, { max, min }: DateRange) {
  if (min && isBefore(date, min)) {
    const floor = startOfMinute(min)
    return isBefore(floor, min) ? addMinutes(floor, 1) : floor
  }
  if (max && isAfter(date, max)) return startOfMinute(max)
  return date
}

export function toNativeInput(date: Date | null | undefined) {
  if (!date || Number.isNaN(date.getTime())) return ""
  return format(date, NATIVE_FORMAT)
}

export function fromNativeInput(value: string) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}
