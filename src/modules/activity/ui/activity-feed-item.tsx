"use client"

import { cn } from "cn"
import { formatDate, formatDistanceToNowStrict } from "date-fns"
import type { Route } from "next"
import Link from "next/link"

import { Hint } from "@/components/hint"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { organizationPath } from "@/lib/organization-path"
import {
  activityActorName,
  activityInstanceHostname,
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

interface ActivityFeedItemProps {
  currentUserId?: string
  item: Activity
  showContext: boolean
  slug: string | undefined
}

export function ActivityFeedItem({
  currentUserId,
  item,
  showContext,
  slug,
}: ActivityFeedItemProps) {
  const Icon = activityRegistry[item.type]?.icon
  const timestamp = new Date(item.timestamp)
  const failed = isFailedActivity(item)
  const actor = item.actorType === "user" ? item.actorSnapshot : null
  const context = showContext
    ? (activityInstanceHostname(item) ??
      (item.referenceType in activityCategoryLabels
        ? activityCategoryLabels[item.referenceType as ActivityCategory]
        : null))
    : null

  return (
    <li className="group/feed relative">
      <span
        aria-hidden
        className="absolute top-12 -bottom-1 left-6.5 w-px bg-border group-last/feed:hidden"
      />
      <Link
        className="flex items-start gap-3 rounded-lg px-2.5 py-2.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        href={
          (slug ? organizationPath(slug, `activity/${item.id}`) : "/") as Route
        }
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            failed
              ? "bg-destructive/10 text-destructive"
              : "bg-primary/10 text-primary",
          )}
        >
          {Icon ? <Icon className="size-4" /> : null}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-3">
            <p className="line-clamp-2 text-sm leading-snug font-medium wrap-break-word">
              {activityText(item)}
            </p>
            <Hint
              content={formatDate(timestamp, "PPpp")}
              render={
                <time
                  className="shrink-0 pt-px text-xs text-muted-foreground tabular-nums"
                  dateTime={timestamp.toISOString()}
                  suppressHydrationWarning
                >
                  {formatDistanceToNowStrict(timestamp, { addSuffix: true })}
                </time>
              }
              side="top"
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {actor && (
                <Avatar className="size-4">
                  <AvatarImage alt="" src={actor.image ?? undefined} />
                  <AvatarFallback className="text-[0.5rem]">
                    {actor.name.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              )}
              <span>{activityActorName(item, currentUserId)}</span>
            </span>
            {context && (
              <>
                <span aria-hidden>·</span>
                <span className="wrap-break-word">{context}</span>
              </>
            )}
          </div>
        </div>
      </Link>
    </li>
  )
}
