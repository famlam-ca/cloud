import type { Icon } from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"

const TONE_CLASS = {
  danger: "stroke-destructive",
  default: "stroke-primary",
  success: "stroke-green-500",
  warning: "stroke-amber-500",
} as const

export function StatCard({
  hint,
  href,
  icon: StatIcon,
  label,
  tone = "default",
  value,
}: {
  hint?: React.ReactNode
  href?: string
  icon: Icon
  label: string
  tone?: keyof typeof TONE_CLASS
  value: React.ReactNode
}) {
  const body = (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex items-center justify-between gap-4">
        <p className="text-2xl font-medium tabular-nums">{value}</p>
        <StatIcon
          className={cn("size-7 shrink-0 stroke-[1.5]", TONE_CLASS[tone])}
        />
      </div>
      <div className="flex flex-col">
        <p className="text-muted-foreground text-sm">{label}</p>
        {hint ? (
          <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
        ) : null}
      </div>
    </div>
  )

  const className =
    "bg-card rounded-xl flex items-start gap-4 px-6 py-5 ring-1 ring-foreground/10"

  return href ? (
    <Link
      className={cn(
        className,
        "hover:bg-[color-mix(in_oklch,var(--card),var(--foreground)_5%)]",
      )}
      href={href as Route}
    >
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

export function UsageBar({
  className,
  value,
}: {
  className?: string
  value: number
}) {
  return (
    <div
      className={cn(
        "bg-muted relative h-1.5 w-full overflow-hidden",
        className,
      )}
    >
      <progress className="sr-only" max={100} value={value} />
      <div
        className={cn(
          "h-full transition-all",
          value >= 90
            ? "bg-destructive"
            : value >= 75
              ? "bg-amber-500"
              : "bg-primary",
        )}
        style={{ width: `${value}%` }}
      />
    </div>
  )
}
