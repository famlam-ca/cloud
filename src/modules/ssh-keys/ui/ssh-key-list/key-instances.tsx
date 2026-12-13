"use client"

import { IconServer2 } from "@tabler/icons-react"
import { cn } from "cn"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { organizationSlugFromPath } from "@/lib/organization-path"
import {
  InstanceStatusBadge,
  StatusDot,
  instanceHref,
} from "@/modules/instances/ui/list/parts"
import type { SSHKeyInstance } from "@/modules/ssh-keys/schemas/ssh-key"

const VISIBLE_IN_ROW = 2

function useOrgSlug() {
  const pathname = usePathname()
  return (pathname && organizationSlugFromPath(pathname)) ?? ""
}

export function KeyInstancesInline({
  className,
  instances,
  onShowAll,
}: {
  className?: string
  instances: SSHKeyInstance[]
  onShowAll: () => void
}) {
  const slug = useOrgSlug()
  const shown = instances.slice(0, VISIBLE_IN_ROW)
  const hidden = instances.length - shown.length

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-x-2 gap-y-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <IconServer2 aria-hidden className="size-3.5 shrink-0" />
      {instances.length === 0 ? (
        <span>No instances</span>
      ) : (
        <ul aria-label="Instances with this key" className="contents">
          {shown.map((instance) => (
            <li className="min-w-0" key={instance.id}>
              <Link
                className="flex min-w-0 items-center gap-1.5 rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
                href={instanceHref(slug, instance.id)}
              >
                <StatusDot className="size-1.5" status={instance.status} />
                <span className="truncate">{instance.hostname}</span>
              </Link>
            </li>
          ))}
          {hidden > 0 ? (
            <li className="shrink-0">
              <button
                className="cursor-pointer rounded-sm whitespace-nowrap underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
                onClick={onShowAll}
                type="button"
              >
                +{hidden} more
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </div>
  )
}

export function KeyInstancesList({
  instances,
}: {
  instances: SSHKeyInstance[]
}) {
  const slug = useOrgSlug()

  if (instances.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This key is not on any instance you can see.
      </p>
    )
  }

  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
      {instances.map((instance) => (
        <li key={instance.id}>
          <Link
            className="flex items-center gap-3 px-3 py-2 text-sm transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
            href={instanceHref(slug, instance.id)}
          >
            <IconServer2
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="flex-1 truncate font-medium">
              {instance.hostname}
            </span>
            <InstanceStatusBadge status={instance.status} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
