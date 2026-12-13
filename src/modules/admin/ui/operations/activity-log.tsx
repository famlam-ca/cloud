"use client"

import { IconActivity } from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"

import { InfiniteScroll } from "@/components/infinite-scroll"
import { JsonCodeBlock } from "@/components/json-code-block"
import { SearchableSelect } from "@/components/searchable-select"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api/client"
import type { ActivityType } from "@/modules/activity/schemas/activity"
import { activityRegistry } from "@/modules/activity/schemas/activity"
import type { AppRouter } from "@/server/api/root"

import { ActivityRow, activityText } from "../shared/activity-row"
import { DetailList } from "../shared/detail-list"

type Item =
  inferRouterOutputs<AppRouter>["admin"]["activity"]["list"]["items"][number]

const ALL = "__all__"
const TYPE_ITEMS = [
  { label: "All types", value: ALL },
  ...(Object.keys(activityRegistry) as ActivityType[])
    .toSorted()
    .map((type) => ({ label: type, value: type })),
]
const ACTOR_ITEMS = [
  { label: "All actors", value: ALL },
  { label: "User", value: "user" },
  { label: "System", value: "system" },
  { label: "External", value: "external" },
]

function referenceHref(item: Item): string | null {
  switch (item.referenceType) {
    case "instance":
      return `/admin/instances/${item.referenceId}`
    case "user":
      return `/admin/users/${item.referenceId}`
    case "organization":
      return `/admin/orgs/${item.referenceId}`
    default:
      return null
  }
}

function ActivityDetailSheet({
  item,
  onOpenChange,
}: {
  item: Item | null
  onOpenChange: (open: boolean) => void
}) {
  const href = item ? referenceHref(item) : null

  return (
    <Sheet onOpenChange={onOpenChange} open={!!item}>
      <SheetContent className="overflow-y-auto">
        {item ? (
          <>
            <SheetHeader className="px-4 pt-4">
              <SheetTitle>{activityText(item)}</SheetTitle>
              <SheetDescription>
                {formatDate(item.timestamp, "PPpp")}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-6 px-4 pb-6">
              <DetailList
                items={[
                  {
                    label: "Type",
                    value: (
                      <span className="font-mono text-xs">{item.type}</span>
                    ),
                  },
                  {
                    label: "Actor",
                    value: item.actorSnapshot ? (
                      <Link
                        className="hover:underline"
                        href={`/admin/users/${item.actorSnapshot.id}` as Route}
                      >
                        {item.actorSnapshot.name}
                      </Link>
                    ) : (
                      item.actorType
                    ),
                  },
                  { label: "Channel", value: item.channel },
                  {
                    label: "Organization",
                    value: item.organization ? (
                      <Link
                        className="hover:underline"
                        href={`/admin/orgs/${item.organization.id}` as Route}
                      >
                        {item.organization.name}
                      </Link>
                    ) : (
                      "Platform"
                    ),
                  },
                  {
                    label: "Reference",
                    value: href ? (
                      <Link
                        className="font-mono text-xs hover:underline"
                        href={href as Route}
                      >
                        {item.referenceType} · {item.referenceId}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs">
                        {item.referenceType} · {item.referenceId}
                      </span>
                    ),
                  },
                  {
                    label: "ID",
                    value: <span className="font-mono text-xs">{item.id}</span>,
                  },
                ]}
              />
              <div className="space-y-2">
                <p className="text-sm font-medium">Metadata</p>
                <JsonCodeBlock
                  contentClassName="max-h-80"
                  value={item.metadata}
                />
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

export function AdminActivityLog() {
  const switchId = React.useId()
  const [organizationId, setOrganizationId] = React.useState(ALL)
  const [type, setType] = React.useState<string>(ALL)
  const [actorType, setActorType] = React.useState<string>(ALL)
  const [failuresOnly, setFailuresOnly] = React.useState(false)
  const [selected, setSelected] = React.useState<Item | null>(null)

  const { data: orgs = [] } = api.admin.organization.list.useQuery()

  const query = api.admin.activity.list.useInfiniteQuery(
    {
      actorType:
        actorType === ALL ? undefined : (actorType as Item["actorType"]),
      failuresOnly: failuresOnly || undefined,
      limit: 50,
      organizationId: organizationId === ALL ? undefined : organizationId,
      type: type === ALL ? undefined : (type as ActivityType),
    },
    { getNextPageParam: (page) => page.nextCursor },
  )

  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const orgItems = React.useMemo(
    () => [
      { label: "All organizations", value: ALL },
      { label: "Platform only", value: "platform" },
      ...orgs.map((o) => ({ keywords: [o.slug], label: o.name, value: o.id })),
    ],
    [orgs],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchableSelect
          aria-label="Filter by organization"
          className="w-full sm:w-52"
          emptyMessage="No matching organizations."
          items={orgItems}
          onValueChange={setOrganizationId}
          searchPlaceholder="Search organizations…"
          value={organizationId}
        />
        <SearchableSelect
          aria-label="Filter by type"
          className="w-full sm:w-64"
          contentClassName="sm:min-w-80"
          emptyMessage="No matching activity types."
          items={TYPE_ITEMS}
          onValueChange={setType}
          renderItem={(item) =>
            item.value === ALL ? (
              item.label
            ) : (
              <span className="font-mono text-xs">{item.label}</span>
            )
          }
          searchPlaceholder="Search activity types…"
          value={type}
        />
        <SearchableSelect
          aria-label="Filter by actor"
          className="w-full sm:w-40"
          emptyMessage="No matching actors."
          items={ACTOR_ITEMS}
          onValueChange={setActorType}
          searchPlaceholder="Search actors…"
          value={actorType}
        />
        <div className="flex items-center gap-2 sm:ml-auto">
          <Switch
            checked={failuresOnly}
            id={switchId}
            onCheckedChange={setFailuresOnly}
            size="sm"
          />
          <Label className="text-sm font-normal" htmlFor={switchId}>
            Failures only
          </Label>
        </div>
      </div>

      <Card className="py-0">
        <CardContent className="px-0">
          {query.isPending ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton className="h-12" key={i} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconActivity />
                </EmptyMedia>
                <EmptyTitle>No activity</EmptyTitle>
                <EmptyDescription>
                  Nothing matches these filters.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="divide-y">
              {items.map((item) => (
                <ActivityRow
                  item={item}
                  key={item.id}
                  onClick={() => setSelected(item)}
                  organizationName={item.organization?.name ?? null}
                />
              ))}
              <InfiniteScroll
                fetchNextPage={query.fetchNextPage}
                hasNextPage={!!query.hasNextPage}
                isFetchingNextPage={query.isFetchingNextPage}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <ActivityDetailSheet
        item={selected}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </div>
  )
}
