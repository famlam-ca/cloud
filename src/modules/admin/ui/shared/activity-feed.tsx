"use client"

import { InfiniteScroll } from "@/components/infinite-scroll"
import type { RouterInputs } from "@/lib/api/client"
import { api } from "@/lib/api/client"

import { ActivityRow } from "./activity-row"

type Filters = Omit<
  RouterInputs["admin"]["activity"]["list"],
  "cursor" | "limit"
>

/** Paged platform activity for one filter set; used on detail pages. */
export function ActivityFeed({
  filters,
  limit = 20,
  showOrganization = false,
}: {
  filters: Filters
  limit?: number
  showOrganization?: boolean
}) {
  const query = api.admin.activity.list.useInfiniteQuery(
    { ...filters, limit },
    { getNextPageParam: (page) => page.nextCursor },
  )

  const items = query.data?.pages.flatMap((page) => page.items) ?? []

  if (query.isPending) {
    return <p className="text-muted-foreground px-4 py-6 text-sm">Loading…</p>
  }
  if (items.length === 0) {
    return (
      <p className="text-muted-foreground px-4 py-6 text-sm">
        No activity recorded.
      </p>
    )
  }

  return (
    <div className="divide-y">
      {items.map((item) => (
        <ActivityRow
          item={item}
          key={item.id}
          organizationName={
            showOrganization ? (item.organization?.name ?? null) : undefined
          }
        />
      ))}
      <InfiniteScroll
        fetchNextPage={query.fetchNextPage}
        hasNextPage={!!query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        isManual
      />
    </div>
  )
}
