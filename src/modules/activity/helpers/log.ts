import { formatDate, isSameDay, isSameYear, subDays } from "date-fns"

import type {
  Activity,
  ActivityCategory,
} from "@/modules/activity/schemas/activity"
import {
  activityCategorySchema,
  renderActivity,
} from "@/modules/activity/schemas/activity"

/** What the org activity log shows, mirrored in the URL search params. */
export interface ActivityLogParams {
  category: ActivityCategory | null
  onlyMine: boolean
  /** 1-based. */
  page: number
  pageSize: number
}

export const ACTIVITY_LOG_PAGE_SIZES = [10, 25, 50, 100] as const
export const ACTIVITY_LOG_DEFAULT_PAGE_SIZE = 25

export const defaultActivityLogParams: ActivityLogParams = {
  category: null,
  onlyMine: false,
  page: 1,
  pageSize: ACTIVITY_LOG_DEFAULT_PAGE_SIZE,
}

export function parseActivityLogParams(
  searchParams: Record<string, string | string[] | undefined>,
): ActivityLogParams {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value

  const category = activityCategorySchema.safeParse(
    first(searchParams.category),
  )
  const page = Number(first(searchParams.page))
  const pageSize = Number(first(searchParams.size))

  return {
    category: category.success ? category.data : null,
    onlyMine: first(searchParams.mine) === "1",
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: (ACTIVITY_LOG_PAGE_SIZES as readonly number[]).includes(pageSize)
      ? pageSize
      : ACTIVITY_LOG_DEFAULT_PAGE_SIZE,
  }
}

/** The search string for `params`, leaving defaults out. */
export function activityLogSearch(params: ActivityLogParams) {
  const search = new URLSearchParams()
  if (params.category) search.set("category", params.category)
  if (params.onlyMine) search.set("mine", "1")
  if (params.page > 1) search.set("page", String(params.page))
  if (params.pageSize !== ACTIVITY_LOG_DEFAULT_PAGE_SIZE)
    search.set("size", String(params.pageSize))
  const value = search.toString()
  return value ? `?${value}` : ""
}

/** The `activity.listPage` input, shared by the page's prefetch and the client query. */
export function activityLogInput(params: ActivityLogParams) {
  return {
    ...(params.category ? { category: params.category } : {}),
    ...(params.onlyMine ? { onlyMine: true } : {}),
    page: params.page,
    pageSize: params.pageSize,
  }
}

/** Renders defensively: old rows can fail today's metadata schema. */
export function activityText(item: Pick<Activity, "metadata" | "type">) {
  try {
    return renderActivity(item)
  } catch {
    const label = item.type.replaceAll("_", " ")
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
}

export function activityActorName(
  item: Pick<Activity, "actorId" | "actorSnapshot" | "actorType">,
  currentUserId?: string,
) {
  if (item.actorType === "user") {
    if (currentUserId && item.actorId === currentUserId) return "You"
    return item.actorSnapshot?.name ?? "Unknown user"
  }
  return item.actorType === "system" ? "System" : "External service"
}

/** The hostname of the instance an entry is about, when its metadata names one. */
export function activityInstanceHostname(item: Pick<Activity, "metadata">) {
  const instance = item.metadata?.instance
  if (
    instance &&
    typeof instance === "object" &&
    "hostname" in instance &&
    typeof instance.hostname === "string"
  ) {
    return instance.hostname
  }
  return null
}

export function isFailedActivity(item: Pick<Activity, "type">) {
  return item.type.endsWith("_failed")
}

/** Groups items (already newest first) by local calendar day. */
export function groupActivityByDay<T extends Pick<Activity, "timestamp">>(
  items: T[],
): { day: Date; items: T[]; key: string }[] {
  const groups: { day: Date; items: T[]; key: string }[] = []

  for (const item of items) {
    const day = new Date(item.timestamp)
    const key = formatDate(day, "yyyy-MM-dd")
    const last = groups.at(-1)
    if (last?.key === key) last.items.push(item)
    else groups.push({ day, items: [item], key })
  }

  return groups
}

export function activityDayLabel(day: Date, now = new Date()) {
  if (isSameDay(day, now)) return "Today"
  if (isSameDay(day, subDays(now, 1))) return "Yesterday"
  return formatDate(day, isSameYear(day, now) ? "EEEE, MMMM d" : "MMMM d, yyyy")
}
