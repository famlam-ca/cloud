"use client"

import { IconActivity } from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"

import { InfiniteScroll } from "@/components/infinite-scroll"
import { JsonCodeBlock } from "@/components/json-code-block"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
const ACTIVITY_TYPES = (
  Object.keys(activityRegistry) as ActivityType[]
).toSorted()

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
  const orgLabel =
    organizationId === ALL
      ? "All organizations"
      : organizationId === "platform"
        ? "Platform only"
        : (orgs.find((o) => o.id === organizationId)?.name ?? "Organization")

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Select
          onValueChange={(v) => setOrganizationId(v ?? ALL)}
          value={organizationId}
        >
          <SelectTrigger
            aria-label="Filter by organization"
            className="w-full sm:w-52"
          >
            <SelectValue>{orgLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All organizations</SelectItem>
            <SelectItem value="platform">Platform only</SelectItem>
            {orgs.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select onValueChange={(v) => setType(v ?? ALL)} value={type}>
          <SelectTrigger aria-label="Filter by type" className="w-full sm:w-64">
            <SelectValue>{type === ALL ? "All types" : type}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            {ACTIVITY_TYPES.map((t) => (
              <SelectItem
                className="font-mono text-xs normal-case"
                key={t}
                value={t}
              >
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select onValueChange={(v) => setActorType(v ?? ALL)} value={actorType}>
          <SelectTrigger
            aria-label="Filter by actor"
            className="w-full capitalize sm:w-40"
          >
            <SelectValue>
              {actorType === ALL ? "All actors" : actorType}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All actors</SelectItem>
            {["user", "system", "external"].map((a) => (
              <SelectItem className="capitalize" key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
