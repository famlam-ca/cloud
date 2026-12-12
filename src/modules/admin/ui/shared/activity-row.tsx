"use client"

import { formatDate } from "date-fns"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { useHydrated } from "@/hooks/use-hydrated"
import type { Activity } from "@/modules/activity/schemas/activity"
import {
  activityRegistry,
  renderActivity,
} from "@/modules/activity/schemas/activity"
import { timeAgo } from "@/modules/admin/helpers/format"

/** Renders defensively: old rows can fail today's metadata schema. */
export function activityText(item: Pick<Activity, "metadata" | "type">) {
  try {
    return renderActivity(item)
  } catch {
    return item.type.replaceAll("_", " ")
  }
}

export function ActivityRow({
  item,
  onClick,
  organizationName,
}: {
  item: Activity
  onClick?: () => void
  organizationName?: string | null
}) {
  const hydrated = useHydrated()

  const ActivityIcon = activityRegistry[item.type]?.icon
  const actor = item.actorSnapshot

  return (
    <button
      className="hover:bg-muted/60 flex w-full items-start gap-3 px-4 py-3 text-left"
      disabled={!onClick}
      onClick={onClick}
      type="button"
    >
      <Avatar className="size-8">
        {actor?.image ? (
          <AvatarImage alt={actor.name} src={actor.image} />
        ) : null}
        <AvatarFallback>
          {ActivityIcon ? <ActivityIcon className="size-4" /> : "?"}
        </AvatarFallback>
      </Avatar>
      <div className="flex-1">
        <p className="truncate text-sm">{activityText(item)}</p>
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
          <span>{actor?.name ?? item.actorType}</span>
          <span aria-hidden>·</span>
          <time
            dateTime={item.timestamp.toISOString()}
            suppressHydrationWarning
            title={hydrated ? formatDate(item.timestamp, "PPpp") : undefined}
          >
            {timeAgo(item.timestamp)}
          </time>
          {organizationName !== undefined ? (
            <>
              <span aria-hidden>·</span>
              <span>{organizationName ?? "Platform"}</span>
            </>
          ) : null}
        </p>
      </div>
      {item.type.endsWith("_failed") ? (
        <Badge variant="destructive">Failed</Badge>
      ) : null}
    </button>
  )
}
