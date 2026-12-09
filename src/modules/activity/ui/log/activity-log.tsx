"use client"

import { IconActivity, IconFilterOff } from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import { usePathname, useRouter } from "next/navigation"
import * as React from "react"

import { PageBody, PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useHydrated } from "@/hooks/use-hydrated"
import { api } from "@/lib/api/client"
import type { ActivityLogParams } from "@/modules/activity/helpers/log"
import {
  activityDayLabel,
  activityLogInput,
  activityLogSearch,
  defaultActivityLogParams,
  groupActivityByDay,
} from "@/modules/activity/helpers/log"

import { ActivityLogItem } from "./activity-log-item"
import { ActivityLogFiltersBar } from "./filters"
import { ActivityLogPagination } from "./pagination"

interface ActivityLogProps {
  currentUserId: string
  params: ActivityLogParams
  slug: string
}

export function ActivityLog({ currentUserId, params, slug }: ActivityLogProps) {
  const router = useRouter()
  const pathname = usePathname()
  const hydrated = useHydrated()

  const [isPending, startTransition] = React.useTransition()

  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const canAudit = orgAccess.permissions.includes("audit:read")

  const [{ items, page, pageCount, total }] =
    api.activity.listPage.useSuspenseQuery(activityLogInput(params), {
      refetchInterval: 60_000,
    })
  const isFiltered = params.category !== null || params.onlyMine

  const navigate = (next: ActivityLogParams, scroll: boolean) => {
    startTransition(() => {
      router.push(`${pathname}${activityLogSearch(next)}` as Route, { scroll })
    })
  }
  const setFilters = (
    filters: Pick<ActivityLogParams, "category" | "onlyMine">,
  ) => navigate({ ...params, ...filters, page: 1 }, false)

  const groups = hydrated
    ? groupActivityByDay(items)
    : [{ day: null, items, key: "all" }]

  return (
    <PageBody>
      <PageHeader
        description={
          canAudit
            ? "Everything that happened in this organization, newest first."
            : "What you did in this organization. Seeing everyone's activity needs the “View audit log” permission."
        }
        title="Activity"
      />
      <ActivityLogFiltersBar
        canAudit={canAudit}
        filters={params}
        onChange={setFilters}
      />
      <Card
        aria-busy={isPending}
        className={cn(
          "overflow-hidden py-0 transition-opacity",
          isPending && "pointer-events-none opacity-60",
        )}
      >
        <CardContent className="px-0">
          {items.length === 0 ? (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {isFiltered ? <IconFilterOff /> : <IconActivity />}
                </EmptyMedia>
                <EmptyTitle>
                  {isFiltered ? "No matching activity" : "No activity yet"}
                </EmptyTitle>
                <EmptyDescription>
                  {isFiltered
                    ? "Nothing matches these filters."
                    : canAudit
                      ? "Changes made in this organization will show up here."
                      : "Changes you make in this organization will show up here."}
                </EmptyDescription>
              </EmptyHeader>
              {isFiltered && (
                <EmptyContent>
                  <Button
                    onClick={() =>
                      setFilters({
                        category: defaultActivityLogParams.category,
                        onlyMine: defaultActivityLogParams.onlyMine,
                      })
                    }
                    variant="outline"
                  >
                    Clear filters
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <>
              {groups.map((group) => (
                <section className="not-first:border-t" key={group.key}>
                  {group.day && (
                    <h2 className="bg-muted/40 text-muted-foreground border-b px-4 py-2 text-xs font-medium">
                      {activityDayLabel(group.day)}
                    </h2>
                  )}
                  <div className="divide-y">
                    {group.items.map((item) => (
                      <ActivityLogItem
                        currentUserId={currentUserId}
                        item={item}
                        key={item.id}
                        showTimeOfDay={hydrated}
                        slug={slug}
                      />
                    ))}
                  </div>
                </section>
              ))}
              <ActivityLogPagination
                disabled={isPending}
                onPageChange={(next) =>
                  navigate({ ...params, page: next }, true)
                }
                onPageSizeChange={(pageSize) =>
                  navigate(
                    {
                      ...params,
                      page:
                        Math.floor(((page - 1) * params.pageSize) / pageSize) +
                        1,
                      pageSize,
                    },
                    false,
                  )
                }
                page={page}
                pageCount={pageCount}
                pageSize={params.pageSize}
                total={total}
              />
            </>
          )}
        </CardContent>
      </Card>
    </PageBody>
  )
}
