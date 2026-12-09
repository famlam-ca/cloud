"use client"

import { IconChevronRight } from "@tabler/icons-react"
import { formatDate, formatDistanceToNowStrict, isToday } from "date-fns"
import Link from "next/link"

import { Hint } from "@/components/hint"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { organizationPath } from "@/lib/organization-path"
import {
  activityActorName,
  activityText,
  isFailedActivity,
} from "@/modules/activity/helpers/log"
import type {
  Activity,
  ActivityCategory,
} from "@/modules/activity/schemas/activity"
import {
  activityCategoryLabels,
  activityRegistry,
} from "@/modules/activity/schemas/activity"

interface ActivityLogItemProps {
  currentUserId: string
  item: Activity
  /** After hydration, entries from earlier days show their time of day (the day is in the group header). */
  showTimeOfDay: boolean
  slug: string
}

export function ActivityLogItem({
  currentUserId,
  item,
  showTimeOfDay,
  slug,
}: ActivityLogItemProps) {
  const Icon = activityRegistry[item.type]?.icon
  const timestamp = new Date(item.timestamp)
  const actor = item.actorType === "user" ? item.actorSnapshot : null
  const category =
    item.referenceType in activityCategoryLabels
      ? activityCategoryLabels[item.referenceType as ActivityCategory]
      : null
  const time =
    showTimeOfDay && !isToday(timestamp)
      ? formatDate(timestamp, "p")
      : formatDistanceToNowStrict(timestamp, { addSuffix: true })

  return (
    <Link
      className="hover:bg-muted/50 focus-visible:bg-muted/50 group/activity flex items-center gap-3 px-4 py-3 outline-none transition-colors"
      href={organizationPath(slug, `activity/${item.id}`)}
    >
      <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
        {Icon ? <Icon className="size-4.5" /> : null}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-sm font-medium">{activityText(item)}</p>
          {isFailedActivity(item) && (
            <Badge className="shrink-0" variant="destructive">
              Failed
            </Badge>
          )}
        </div>
        <div className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            {actor && (
              <Avatar className="size-4">
                <AvatarImage alt="" src={actor.image ?? undefined} />
                <AvatarFallback className="text-[0.5rem]">
                  {actor.name.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            )}
            <span className="truncate">
              {activityActorName(item, currentUserId)}
            </span>
          </span>
          {category && (
            <>
              <span aria-hidden>·</span>
              <span>{category}</span>
            </>
          )}
          <span aria-hidden className="sm:hidden">
            ·
          </span>
          <time
            className="sm:hidden"
            dateTime={timestamp.toISOString()}
            suppressHydrationWarning
          >
            {time}
          </time>
        </div>
      </div>
      <Hint
        label={formatDate(timestamp, "PPpp")}
        render={
          <time
            className="text-muted-foreground hidden shrink-0 text-xs tabular-nums sm:block"
            dateTime={timestamp.toISOString()}
            suppressHydrationWarning
          >
            {time}
          </time>
        }
        side="top"
      />
      <IconChevronRight className="text-muted-foreground/60 group-hover/activity:text-foreground size-4 shrink-0 transition-colors" />
    </Link>
  )
}
