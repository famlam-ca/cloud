import { TRPCError } from "@trpc/server"
import * as z from "zod"

const DAY = 24 * 60 * 60

const SLACK_SECONDS = 60 * 60
const OVER_MAX_SLACK_SECONDS = DAY

export function expiryInputSchema(maxDays: number) {
  return {
    expiresAt: z
      .date()
      .nullish()
      .describe(
        `When it expires, at most ${maxDays} days ahead. Empty means never.`,
      ),
    expiresInDays: z
      .int()
      .min(1)
      .max(maxDays)
      .nullish()
      .describe("Deprecated: use expiresAt. Ignored when expiresAt is set."),
  }
}

/**
 * Seconds from `now` until the requested expiry, within `[minDays, maxDays]`,
 * or `undefined` for "never". A date slightly outside the bounds (the form
 * sat open for a while, a leap year) is clamped; anything further off is
 * rejected.
 */
export function expiresInSeconds(
  input: { expiresAt?: Date | null; expiresInDays?: number | null },
  { maxDays, minDays = 0 }: { maxDays: number; minDays?: number },
  now = new Date(),
) {
  if (input.expiresAt) {
    const seconds = Math.round(
      (input.expiresAt.getTime() - now.getTime()) / 1000,
    )
    const min = Math.max(minDays * DAY, 60)
    const max = maxDays * DAY
    const lowSlack = minDays > 0 ? SLACK_SECONDS : 0
    if (seconds < min - lowSlack || seconds > max + OVER_MAX_SLACK_SECONDS) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          minDays > 0
            ? `Pick an expiry between ${minDays} and ${maxDays} days from now.`
            : `Pick an expiry in the future, at most ${maxDays} days from now.`,
      })
    }
    return Math.min(Math.max(seconds, min), max)
  }
  if (input.expiresInDays) return input.expiresInDays * DAY
  return undefined
}
