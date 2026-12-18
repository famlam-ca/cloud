"use client"

import { cn } from "cn"
import { formatDate, formatDistanceToNowStrict } from "date-fns"

import { Hint } from "@/components/hint"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { CLOUD_LOCATIONS } from "@/constants/app"
import { useInstancePowerAction } from "@/modules/instances/hooks/use-instance-power-action"
import type { InstanceListItem } from "@/modules/instances/schemas/instance"

import {
  InstanceIdentity,
  InstanceIp,
  InstanceStatusBadge,
  ResourceSummary,
  primaryIp,
} from "./parts"
import { InstanceRowActions, InstanceRowError, rowFailure } from "./row-actions"

const location = CLOUD_LOCATIONS.at(0)

const COLUMN_COUNT = 7

function InstanceTableHeader() {
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        <TableHead className="pl-4">Instance</TableHead>
        <TableHead>Status</TableHead>
        <TableHead className="hidden lg:table-cell">Resources</TableHead>
        <TableHead>IP address</TableHead>
        <TableHead className="hidden xl:table-cell">Region</TableHead>
        <TableHead className="hidden lg:table-cell">Created</TableHead>
        <TableHead className="w-12 pr-4">
          <span className="sr-only">Actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  )
}

function InstanceTableRow({
  instance,
  slug,
}: {
  instance: InstanceListItem
  slug: string
}) {
  const power = useInstancePowerAction()
  const hasFailed = rowFailure(power) !== null

  return (
    <>
      <TableRow
        aria-busy={power.isPending}
        className={cn(
          "group/row relative cursor-pointer",
          hasFailed && "border-b-0",
        )}
      >
        <TableCell className="max-w-64 py-3 pl-4">
          <InstanceIdentity instance={instance} slug={slug} />
        </TableCell>
        <TableCell>
          <InstanceStatusBadge status={instance.status} />
        </TableCell>
        <TableCell className="hidden lg:table-cell">
          <ResourceSummary className="flex-nowrap" instance={instance} />
        </TableCell>
        <TableCell>
          <InstanceIp ip={primaryIp(instance)} />
        </TableCell>
        <TableCell className="hidden text-muted-foreground xl:table-cell">
          {location ? (
            <Hint
              content={location.location}
              render={
                <span className="relative z-10 font-mono text-xs">
                  {location.region}
                </span>
              }
              side="top"
            />
          ) : (
            "—"
          )}
        </TableCell>
        <TableCell className="hidden text-muted-foreground lg:table-cell">
          {instance.createdAt ? (
            <Hint
              content={formatDate(instance.createdAt, "PPpp")}
              render={
                <span className="relative z-10 whitespace-nowrap">
                  {formatDistanceToNowStrict(instance.createdAt, {
                    addSuffix: true,
                  })}
                </span>
              }
              side="top"
            />
          ) : (
            "—"
          )}
        </TableCell>
        <TableCell className="pr-4 text-right">
          <InstanceRowActions instance={instance} power={power} slug={slug} />
        </TableCell>
      </TableRow>
      {hasFailed && (
        <TableRow className="hover:bg-transparent">
          <TableCell className="px-4 pt-0 pb-3" colSpan={COLUMN_COUNT}>
            <InstanceRowError instance={instance} power={power} />
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

export function InstanceTable({
  instances,
  slug,
}: {
  instances: InstanceListItem[]
  slug: string
}) {
  return (
    <Table>
      <InstanceTableHeader />
      <TableBody>
        {instances.map((instance) => (
          <InstanceTableRow instance={instance} key={instance.id} slug={slug} />
        ))}
      </TableBody>
    </Table>
  )
}

/** Shaped like `InstanceTable`, with the real column headers. */
export function InstanceTableSkeleton({ rows }: { rows: number }) {
  return (
    <Table>
      <InstanceTableHeader />
      <TableBody>
        {Array.from({ length: rows }, (_, i) => (
          <TableRow className="hover:bg-transparent" key={i}>
            <TableCell className="py-3 pl-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0 rounded-lg" />
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            </TableCell>
            <TableCell>
              <Skeleton className="h-5.5 w-20 rounded-full" />
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <Skeleton className="h-4 w-44" />
            </TableCell>
            <TableCell>
              <Skeleton className="h-4 w-32" />
            </TableCell>
            <TableCell className="hidden xl:table-cell">
              <Skeleton className="h-4 w-20" />
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <Skeleton className="h-4 w-24" />
            </TableCell>
            <TableCell className="pr-4">
              <Skeleton className="ml-auto size-9 rounded-xl" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
