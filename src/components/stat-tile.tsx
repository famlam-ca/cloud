import type { Icon } from "@tabler/icons-react"
import { IconArrowUpRight } from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"
import type * as React from "react"

export interface StatTileProps {
  hint?: string
  href?: Route
  icon: Icon
  label: string
  value: React.ReactNode
}

/** Icon, big number and label. Links somewhere when given an `href`. */
export function StatTile({
  hint,
  href,
  icon: Icon,
  label,
  value,
}: StatTileProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-heading text-2xl font-semibold tabular-nums">
          {value ?? "—"}
        </p>
        <span className="bg-primary/10 text-primary flex size-9 items-center justify-center rounded-lg">
          <Icon className="size-4.5" />
        </span>
      </div>
      <div className="mt-2">
        <p className="text-muted-foreground text-sm">{label}</p>
        <div className="mt-0.5 flex items-center gap-1">
          {hint && <p className="text-muted-foreground/80 text-xs">{hint}</p>}
          {href && (
            <IconArrowUpRight className="text-muted-foreground ml-auto size-4 opacity-0 transition-opacity group-hover/tile:opacity-100" />
          )}
        </div>
      </div>
    </>
  )

  const className =
    "group/tile bg-card ring-foreground/5 flex flex-col rounded-xl p-4 shadow-lg ring-1 transition-shadow"

  return href ? (
    <Link
      className={cn(className, "hover:ring-primary/30 hover:shadow-xl")}
      href={href}
    >
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}
