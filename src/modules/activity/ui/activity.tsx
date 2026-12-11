"use client"

import { IconActivity, IconChevronRight } from "@tabler/icons-react"
import { cn } from "cn"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { InfiniteScroll } from "@/components/infinite-scroll"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { useHydrated } from "@/hooks/use-hydrated"
import type { RouterInputs } from "@/lib/api/client"
import { api } from "@/lib/api/client"
import {
  organizationPath,
  organizationSlugFromPath,
} from "@/lib/organization-path"
import {
  activityDayLabel,
  groupActivityByDay,
} from "@/modules/activity/helpers/log"
import { ActivityFeedItem } from "@/modules/activity/ui/activity-feed-item"

interface ActivityCardProps {
  className?: string
  currentUserId?: string
  instanceId?: string
  scope: RouterInputs["activity"]["list"]["scope"]
}

export function ActivityCard({
  className,
  currentUserId,
  instanceId,
  scope,
}: ActivityCardProps) {
  const pathname = usePathname()
  const slug = pathname ? organizationSlugFromPath(pathname) : undefined
  const activityPath = slug ? organizationPath(slug, "activity") : "/"

  const [activity, query] = api.activity.list.useSuspenseInfiniteQuery(
    {
      ...(scope === "instance" ? { instanceId } : {}),
      limit: DEFAULT_PAGE_SIZE,
      scope,
    },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      refetchInterval: 60000,
    },
  )
  const hydrated = useHydrated()

  const items = activity.pages.flatMap((page) => page.items)
  const groups = hydrated
    ? groupActivityByDay(items)
    : [{ day: null, items, key: "all" }]

  return (
    <Card className={cn("@container gap-3 pb-0 pt-6", className)}>
      <CardHeader className="items-center px-4">
        <CardTitle className="flex items-center gap-2">
          <IconActivity className="stroke-primary size-5" />
          <p>Activity</p>
        </CardTitle>
        <CardAction className="self-center">
          <Button
            className="px-0"
            nativeButton={false}
            render={<Link href={activityPath} />}
            size="sm"
            variant="link"
          >
            View all <IconChevronRight />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col px-0 overflow-y-scroll">
        <div className="px-1 pb-[calc(var(--card-spacing)-0.625rem)]">
          {items.length ? (
            groups.map((group) => (
              <section className="not-first:mt-2" key={group.key}>
                {group.day && (
                  <h3 className="bg-card text-muted-foreground sticky top-0 z-10 px-2.5 py-1.5 text-xs font-medium">
                    {activityDayLabel(group.day)}
                  </h3>
                )}
                <ol className="flex flex-col">
                  {group.items.map((item) => (
                    <ActivityFeedItem
                      currentUserId={currentUserId}
                      item={item}
                      key={item.id}
                      showContext={scope !== "instance"}
                      slug={slug}
                    />
                  ))}
                </ol>
              </section>
            ))
          ) : (
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconActivity />
                </EmptyMedia>
                <EmptyTitle>No activity yet</EmptyTitle>
                <EmptyDescription>
                  {scope === "instance"
                    ? "Changes to this instance will show up here."
                    : "Changes made in this organization will show up here."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <InfiniteScroll
            className={cn(query.hasNextPage ? "flex" : "hidden")}
            fetchNextPage={query.fetchNextPage}
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
          />
        </div>
      </CardContent>
    </Card>
  )
}
