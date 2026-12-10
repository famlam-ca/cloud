"use client"

import {
  IconCirclePlus,
  IconFilterOff,
  IconSearch,
  IconServer2,
  IconX,
} from "@tabler/icons-react"
import Link from "next/link"
import * as React from "react"

import { PageBody, PageHeader } from "@/components/page-header"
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import {
  getInstanceStatusGroup,
  isTransitionalStatus,
} from "@/modules/instances/helpers/status"
import type { InstanceListItem } from "@/modules/instances/schemas/instance"

import { InstanceCards } from "./cards"
import type { StatusFilterValue } from "./status-filter"
import { StatusFilter } from "./status-filter"
import { InstanceTable } from "./table"

/** How often to refresh while something is starting, stopping, etc. */
const TRANSITION_POLL_MS = 4000

const SORTS = {
  name: {
    compare: (a: InstanceListItem, b: InstanceListItem) =>
      a.hostname.localeCompare(b.hostname, undefined, { numeric: true }),
    label: "Name (A–Z)",
  },
  newest: {
    compare: (a: InstanceListItem, b: InstanceListItem) =>
      (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
    label: "Newest first",
  },
  oldest: {
    compare: (a: InstanceListItem, b: InstanceListItem) =>
      (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0),
    label: "Oldest first",
  },
} as const

type SortKey = keyof typeof SORTS

function matchesSearch(instance: InstanceListItem, query: string) {
  if (!query) return true
  return [
    instance.hostname,
    instance.id,
    instance.operatingSystem?.name,
    ...instance.ipAllocations.map((allocation) => allocation.ipAddress),
  ].some((value) => value?.toLowerCase().includes(query))
}

export function InstanceList({ slug }: { slug: string }) {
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

  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const canCreate =
    orgAccess.permissions.includes("instance:create") &&
    orgAccess.permissions.includes("sshKey:read")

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

  const newInstanceButton = canCreate && (
    <Button
      nativeButton={false}
      render={<Link href={organizationPath(slug, "instances/create")} />}
    >
      <IconCirclePlus /> New instance
    </Button>
  )

  const header = (
    <PageHeader
      actions={newInstanceButton}
      description="Your virtual machines, their status and how to reach them."
      title="Instances"
    />
  )

  if (instances.length === 0) {
    return (
      <PageBody>
        {header}
        <Empty className="bg-card/60 border border-dashed py-20">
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
          {newInstanceButton && (
            <EmptyContent>{newInstanceButton}</EmptyContent>
          )}
        </Empty>
      </PageBody>
    )
  }

  return (
    <PageBody>
      {header}

      <StatusFilter counts={counts} onChange={setStatus} value={status} />

      <Card className="gap-0 py-0" size="sm">
        <div className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center">
          <InputGroup className="sm:max-w-xs">
            <InputGroupAddon>
              <IconSearch />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Search instances"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, IP or image…"
              value={search}
            />
            {search && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  size="icon-xs"
                >
                  <IconX />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
          <div className="flex items-center gap-2 sm:ml-auto">
            <p
              aria-live="polite"
              className="text-muted-foreground mr-auto text-sm tabular-nums sm:mr-2"
            >
              {isFiltering
                ? `${visible.length} of ${instances.length}`
                : plural(instances.length, "instance")}
            </p>
            <Select
              onValueChange={(value) => value && setSort(value as SortKey)}
              value={sort}
            >
              <SelectTrigger aria-label="Sort instances" className="w-40">
                <SelectValue>{SORTS[sort].label}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {Object.entries(SORTS).map(([key, { label }]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {visible.length === 0 ? (
          <Empty className="py-14">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IconFilterOff />
              </EmptyMedia>
              <EmptyTitle>No matching instances</EmptyTitle>
              <EmptyDescription>
                Nothing matches your search and filters
                {query.hasNextPage ? " in the instances loaded so far" : ""}.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={clearFilters} variant="outline">
                Clear filters
              </Button>
            </EmptyContent>
          </Empty>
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

        {query.hasNextPage && (
          <div className="flex justify-center border-t p-3">
            <Button
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              variant="ghost"
            >
              {query.isFetchingNextPage && <Spinner />}
              Load more instances
            </Button>
          </div>
        )}
      </Card>
    </PageBody>
  )
}
