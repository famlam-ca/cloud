"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useInstancePowerAction } from "@/modules/instances/hooks/use-instance-power-action"
import type { InstanceListItem } from "@/modules/instances/schemas/instance"

import {
  InstanceIdentity,
  InstanceIp,
  InstanceStatusBadge,
  ResourceSummary,
  primaryIp,
} from "./parts"
import { InstanceRowActions, InstanceRowError } from "./row-actions"

function InstanceCard({
  instance,
  slug,
}: {
  instance: InstanceListItem
  slug: string
}) {
  const power = useInstancePowerAction()

  return (
    <li aria-busy={power.isPending}>
      <div className="group/row relative flex flex-col gap-3 px-4 py-3.5 transition-colors active:bg-muted/60">
        <div className="flex items-start justify-between gap-2">
          <InstanceIdentity instance={instance} slug={slug} />
          <InstanceRowActions instance={instance} power={power} slug={slug} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-13">
          <InstanceStatusBadge status={instance.status} />
          <InstanceIp ip={primaryIp(instance)} />
        </div>
        <ResourceSummary className="pl-13" instance={instance} />
      </div>
      <InstanceRowError
        className="mx-4 mb-3.5 w-auto"
        instance={instance}
        power={power}
      />
    </li>
  )
}

/** Phone layout: a stacked card per instance, the whole card opens it. */
export function InstanceCards({
  instances,
  slug,
}: {
  instances: InstanceListItem[]
  slug: string
}) {
  return (
    <ul className="flex flex-col divide-y">
      {instances.map((instance) => (
        <InstanceCard instance={instance} key={instance.id} slug={slug} />
      ))}
    </ul>
  )
}

/** Shaped like `InstanceCards`. */
export function InstanceCardsSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col divide-y">
      {Array.from({ length: rows }, (_, i) => (
        <div className="flex flex-col gap-3 px-4 py-3.5" key={i}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-lg" />
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="size-9 shrink-0 rounded-xl" />
          </div>
          <div className="flex h-7 items-center gap-3 pl-13">
            <Skeleton className="h-5.5 w-20 rounded-full" />
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="pl-13">
            <Skeleton className="h-4 w-44" />
          </div>
        </div>
      ))}
    </div>
  )
}
