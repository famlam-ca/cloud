"use client"

import { cn } from "cn"
import { CpuIcon, HardDriveIcon, MemoryStickIcon } from "lucide-react"
import type { Route } from "next"
import Link from "next/link"
import type * as React from "react"

import { Badge } from "@/components/ui/badge"
import { organizationPath } from "@/lib/organization-path"
import { formatMemory } from "@/modules/catalog/helpers/display"
import { getFamilyIcon } from "@/modules/catalog/ui/catalog-icon"
import {
  formatInstanceStatus,
  getInstanceStatusAnimation,
  getInstanceStatusBadgeVariant,
  getInstanceStatusColor,
} from "@/modules/instances/helpers/status"
import type {
  InstanceListItem,
  InstanceStatusEnum,
} from "@/modules/instances/schemas/instance"
import { IPAddress } from "@/modules/instances/ui/shared/ip-address"

export function instanceHref(slug: string, id: string, sub = "") {
  return organizationPath(slug, `instances/${id}${sub}`) as Route
}

export function primaryIp(instance: InstanceListItem) {
  return (
    instance.ipAllocations.find((allocation) => allocation.isPrimary) ??
    instance.ipAllocations[0]
  )?.ipAddress
}

export function StatusDot({
  className,
  status,
}: {
  className?: string
  status: InstanceStatusEnum
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        getInstanceStatusColor(status),
        getInstanceStatusAnimation(status),
        className,
      )}
    />
  )
}

export function InstanceStatusBadge({
  status,
}: {
  status: InstanceStatusEnum
}) {
  return (
    <Badge
      className="h-5.5 px-2"
      variant={getInstanceStatusBadgeVariant(status)}
    >
      <StatusDot className="size-1.5" status={status} />
      {formatInstanceStatus(status)}
    </Badge>
  )
}

export function InstanceIdentity({
  instance,
  slug,
}: {
  instance: InstanceListItem
  slug: string
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
        <IconSlot
          className="size-5"
          icon={getFamilyIcon(instance.operatingSystem?.release.family)}
        />
      </span>
      <div className="min-w-0">
        <Link
          className="line-clamp-1 rounded-sm font-medium wrap-anywhere whitespace-normal transition-colors outline-none group-hover/row:text-primary after:absolute after:inset-0 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          href={instanceHref(slug, instance.id)}
        >
          {instance.hostname}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {instance.operatingSystem?.name ?? "Unknown image"}
        </p>
      </div>
    </div>
  )
}

function IconSlot({
  className,
  icon: SlotIcon,
}: {
  className?: string
  icon: React.ComponentType<{ "aria-hidden"?: boolean; className?: string }>
}) {
  return <SlotIcon aria-hidden className={className} />
}

export function ResourceSummary({
  className,
  instance,
}: {
  className?: string
  instance: Pick<InstanceListItem, "cores" | "disk" | "memory">
}) {
  const items = [
    { icon: CpuIcon, label: "vCPU", value: `${instance.cores} vCPU` },
    {
      icon: MemoryStickIcon,
      label: "Memory",
      value: formatMemory(instance.memory),
    },
    { icon: HardDriveIcon, label: "Disk", value: `${instance.disk} GB` },
  ]

  return (
    <ul
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums",
        className,
      )}
    >
      {items.map(({ icon: ItemIcon, label, value }) => (
        <li className="inline-flex items-center gap-1" key={label}>
          <ItemIcon aria-hidden className="size-3.5 opacity-70" />
          <span className="sr-only">{label}: </span>
          {value}
        </li>
      ))}
    </ul>
  )
}

/** The primary IP, hidden until revealed; sits above the row's link. */
export function InstanceIp({ ip }: { ip: string | undefined }) {
  if (!ip) {
    return <span className="text-sm text-muted-foreground">Not assigned</span>
  }

  return (
    <IPAddress
      className="relative z-10 -ml-1.5"
      ipAddress={ip}
      showGlobe={false}
    />
  )
}
