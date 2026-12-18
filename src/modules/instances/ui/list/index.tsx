"use client"

import { IconFilterOff, IconServer2 } from "@tabler/icons-react"
import * as React from "react"

import { ActionError } from "@/components/action-error"
import { PageBody } from "@/components/page-header"
import { PendingLabel } from "@/components/pending-label"
import { QueryBoundary } from "@/components/query-error"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import {
  getInstanceStatusGroup,
  isTransitionalStatus,
} from "@/modules/instances/helpers/status"
import type { InstanceListItem } from "@/modules/instances/schemas/instance"

import { InstanceCards } from "./cards"
import {
  CreateInstanceButton,
  InstanceListHeader,
  useCanCreateInstance,
} from "./header"
import { InstanceListBodySkeleton } from "./skeleton"
import { SORTS, type SortKey } from "./sort"
import {
  STATUS_FILTER_LABELS,
  StatusFilter,
  type StatusFilterValue,
} from "./status-filter"
import { InstanceTable } from "./table"
import { InstanceToolbar } from "./toolbar"

/** How often to refresh while something is starting, stopping, etc. */
const TRANSITION_POLL_MS = 4000

function matchesSearch(instance: InstanceListItem, query: string) {
  if (!query) return true
  return [
    instance.hostname,
    instance.id,
    instance.operatingSystem?.name,
    ...instance.ipAllocations.map((allocation) => allocation.ipAddress),
  ].some((value) => value?.toLowerCase().includes(query))
}

/** How many instances are shown, honest about ones not loaded yet. */
function countLabel({
  isFiltering,
  isPartial,
  total,
  visible,
}: {
  isFiltering: boolean
  isPartial: boolean
  total: number
  visible: number
}) {
  if (isFiltering && visible === 0) return "No matches"
  if (isFiltering) return `${visible} of ${total}${isPartial ? " loaded" : ""}`
  return `${plural(total, "instance")}${isPartial ? " loaded" : ""}`
}

/** First use: nothing has been created, or nothing the user may see. */
function NoInstances({ slug }: { slug: string }) {
  const { canCreate } = useCanCreateInstance()

  return (
    <Empty className="border border-dashed bg-card/60 py-20">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconServer2 />
        </EmptyMedia>
        <EmptyTitle>No instances yet</EmptyTitle>
        <EmptyDescription>
          {canCreate
            ? "Spin up your first virtual machine. Pick an image and a plan, and it's running in about a minute."
            : "There are no instances you can see in this organization. Ask an admin to create one or give you access."}
        </EmptyDescription>
      </EmptyHeader>
      {canCreate && (
        <EmptyContent>
          <CreateInstanceButton label="Create instance" slug={slug} />
        </EmptyContent>
      )}
    </Empty>
  )
}

/** Instances exist, but none match the search and status filter. */
function NoMatches({
  isPartial,
  onClear,
  search,
  status,
}: {
  isPartial: boolean
  onClear: () => void
  search: string
  status: StatusFilterValue
}) {
  const kind =
    status === "all"
      ? "instances"
      : `${STATUS_FILTER_LABELS[status].toLowerCase()} instances`

  return (
    <Empty className="py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconFilterOff />
        </EmptyMedia>
        <EmptyTitle className="wrap-anywhere">
          No {kind}
          {search && (
            <>
              {" "}
              match{" "}
              <span className="tracking-normal normal-case">“{search}”</span>
            </>
          )}
        </EmptyTitle>
        <EmptyDescription>
          {isPartial
            ? "Only the instances loaded so far were checked. Load more below to check the rest."
            : search
              ? "Search looks at names, IDs, IP addresses and images."
              : "None of your instances has this status right now."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onClear} variant="outline">
          {search
            ? status === "all"
              ? "Clear search"
              : "Clear search and filter"
            : "Show all instances"}
        </Button>
      </EmptyContent>
    </Empty>
  )
}

function InstanceListBody({ slug }: { slug: string }) {
  const [data, query] = api.instance.list.useSuspenseInfiniteQuery(
    { limit: DEFAULT_PAGE_SIZE },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      // Keep transitions (starting, provisioning, …) moving without a reload.
      refetchInterval: (q) =>
        q.state.data?.pages.some((page) =>
          page.items.some((instance) => isTransitionalStatus(instance.status)),
        )
          ? TRANSITION_POLL_MS
          : false,
    },
  )

  const [search, setSearch] = React.useState("")
  const [status, setStatus] = React.useState<StatusFilterValue>("all")
  const [sort, setSort] = React.useState<SortKey>("newest")

  const instances = React.useMemo(
    () => data.pages.flatMap((page) => page.items),
    [data],
  )

  const counts = React.useMemo(() => {
    const result: Record<StatusFilterValue, number> = {
      all: instances.length,
      busy: 0,
      failed: 0,
      running: 0,
      stopped: 0,
    }
    for (const instance of instances) {
      result[getInstanceStatusGroup(instance.status)] += 1
    }
    return result
  }, [instances])

  const normalizedSearch = search.trim().toLowerCase()
  const visible = React.useMemo(
    () =>
      instances
        .filter(
          (instance) =>
            (status === "all" ||
              getInstanceStatusGroup(instance.status) === status) &&
            matchesSearch(instance, normalizedSearch),
        )
        .toSorted(SORTS[sort].compare),
    [instances, normalizedSearch, sort, status],
  )

  const isFiltering = normalizedSearch !== "" || status !== "all"

  function clearFilters() {
    setSearch("")
    setStatus("all")
  }

  const { hasNextPage } = query

  if (instances.length === 0) return <NoInstances slug={slug} />

  return (
    <>
      <StatusFilter
        counts={counts}
        isPartial={hasNextPage}
        onChange={setStatus}
        value={status}
      />

      <Card className="gap-0 py-0" size="sm">
        <InstanceToolbar
          count={countLabel({
            isFiltering,
            isPartial: hasNextPage,
            total: instances.length,
            visible: visible.length,
          })}
          onSearchChange={setSearch}
          onSortChange={setSort}
          search={search}
          sort={sort}
        />

        {query.isRefetchError && query.error && (
          <div className="border-b p-4">
            <ActionError
              error={query.error}
              note="What you see here may be out of date."
              title="Couldn't refresh the instances"
            >
              <Button
                disabled={query.isRefetching}
                onClick={() => void query.refetch()}
                size="sm"
                variant="outline"
              >
                <PendingLabel
                  pending={query.isRefetching}
                  pendingLabel="Refreshing…"
                >
                  Try again
                </PendingLabel>
              </Button>
            </ActionError>
          </div>
        )}

        {visible.length === 0 ? (
          <NoMatches
            isPartial={hasNextPage}
            onClear={clearFilters}
            search={search.trim()}
            status={status}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <InstanceTable instances={visible} slug={slug} />
            </div>
            <div className="md:hidden">
              <InstanceCards instances={visible} slug={slug} />
            </div>
          </>
        )}

        {hasNextPage && (
          <div className="flex flex-col items-center gap-3 border-t p-3">
            {query.isFetchNextPageError && query.error && (
              <ActionError
                error={query.error}
                title="Couldn't load more instances"
              />
            )}
            <Button
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              variant="ghost"
            >
              <PendingLabel
                pending={query.isFetchingNextPage}
                pendingLabel="Loading…"
              >
                {query.isFetchNextPageError
                  ? "Try again"
                  : "Load more instances"}
              </PendingLabel>
            </Button>
          </div>
        )}
      </Card>
    </>
  )
}

export function InstanceList({ slug }: { slug: string }) {
  return (
    <PageBody>
      <InstanceListHeader slug={slug} />
      <QueryBoundary
        fallback={<InstanceListBodySkeleton />}
        title="Couldn't load the instances"
      >
        <InstanceListBody slug={slug} />
      </QueryBoundary>
    </PageBody>
  )
}
