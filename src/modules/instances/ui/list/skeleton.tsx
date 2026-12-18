"use client"

import { useParams } from "next/navigation"

import { PageBody } from "@/components/page-header"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

import { InstanceCardsSkeleton } from "./cards"
import { InstanceListHeader } from "./header"
import { StatusFilter } from "./status-filter"
import { InstanceTableSkeleton } from "./table"
import { InstanceToolbar } from "./toolbar"

/**
 * Everything below the page header while the instances load. The filters,
 * toolbar and column headers are the real ones; only counts and rows are
 * placeholders.
 */
export function InstanceListBodySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading instances"
      className="flex flex-col gap-6"
    >
      <StatusFilter value="all" />
      <Card className="gap-0 py-0" size="sm">
        <InstanceToolbar
          count={<Skeleton className="h-5 w-24" />}
          disabled
          search=""
          sort="newest"
        />
        <div className="hidden md:block">
          <InstanceTableSkeleton rows={rows} />
        </div>
        <div className="md:hidden">
          <InstanceCardsSkeleton rows={rows} />
        </div>
      </Card>
    </div>
  )
}

/** The whole instances page while its route loads. */
export function InstanceListSkeleton() {
  const { slug } = useParams<{ slug: string }>()

  return (
    <PageBody>
      <InstanceListHeader slug={slug} />
      <InstanceListBodySkeleton />
    </PageBody>
  )
}
