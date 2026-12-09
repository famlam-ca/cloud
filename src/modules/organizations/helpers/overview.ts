import { DEFAULT_PAGE_SIZE } from "@/constants/app"

/**
 * `instance.list` input shared by the overview's server prefetch and its
 * client cards (and the instances page), so they all hit one cache entry.
 * Lives outside the `"use client"` components: a server component importing a
 * value from a client module gets a client reference, not the value.
 */
export const RECENT_INSTANCES_INPUT = { limit: DEFAULT_PAGE_SIZE }

/**
 * Cookie that hides the overview's "Get started" card for one organization.
 * A cookie (not localStorage) so the server can skip rendering the card and
 * it never flashes in on load. Keyed by org ID so a slug rename keeps it.
 */
export function gettingStartedDismissedCookie(organizationId: string) {
  return `getting_started_dismissed_${organizationId}`
}

export const GETTING_STARTED_DISMISSED_MAX_AGE = 60 * 60 * 24 * 365
