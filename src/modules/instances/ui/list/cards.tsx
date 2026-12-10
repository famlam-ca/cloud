"use client"

import type { InstanceListItem } from "@/modules/instances/schemas/instance"

import {
  InstanceIdentity,
  InstanceIp,
  InstanceRowActions,
  InstanceStatusBadge,
  ResourceSummary,
  primaryIp,
} from "./parts"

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
        <li
          className="group/row active:bg-muted/60 relative flex flex-col gap-3 px-4 py-3.5 transition-colors"
          key={instance.id}
        >
          <div className="flex items-start justify-between gap-2">
            <InstanceIdentity instance={instance} slug={slug} />
            <InstanceRowActions instance={instance} slug={slug} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-13">
            <InstanceStatusBadge status={instance.status} />
            <InstanceIp ip={primaryIp(instance)} />
          </div>
          <ResourceSummary className="pl-13" instance={instance} />
        </li>
      ))}
    </ul>
  )
}
