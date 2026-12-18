"use client"

import { cn } from "cn"

import { Skeleton } from "@/components/ui/skeleton"
import type { InstanceStatusGroup } from "@/modules/instances/helpers/status"

export type StatusFilterValue = "all" | InstanceStatusGroup

/** Exact below 1,000, compact ("1.2K") above. */
const countFormat = new Intl.NumberFormat("en", { notation: "compact" })

const OPTIONS: { dot?: string; label: string; value: StatusFilterValue }[] = [
  { label: "All", value: "all" },
  { dot: "bg-green-500", label: "Running", value: "running" },
  { dot: "bg-gray-500", label: "Stopped", value: "stopped" },
  { dot: "bg-amber-500 animate-pulse", label: "In progress", value: "busy" },
  { dot: "bg-destructive", label: "Failed", value: "failed" },
]

export const STATUS_FILTER_LABELS = Object.fromEntries(
  OPTIONS.map(({ label, value }) => [value, label]),
) as Record<StatusFilterValue, string>

/** Without `counts` (still loading) it is disabled and shows placeholders. */
export function StatusFilter({
  counts,
  isPartial = false,
  onChange,
  value,
}: {
  counts?: Record<StatusFilterValue, number>
  /** More instances exist than are counted, so counts read "50+". */
  isPartial?: boolean
  onChange?: (value: StatusFilterValue) => void
  value: StatusFilterValue
}) {
  const visible = OPTIONS.filter(
    (option) =>
      option.value === "all" ||
      option.value === "running" ||
      option.value === "stopped" ||
      (counts && counts[option.value] > 0) ||
      option.value === value,
  )

  return (
    <fieldset className="relative -mx-1 flex min-w-0 scrollbar-none gap-2 overflow-x-auto px-1 py-1">
      <legend className="sr-only">Filter by status</legend>
      {visible.map((option) => {
        const isActive = option.value === value
        return (
          <label
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-xl bg-card px-3.5 py-2 ring-1 ring-foreground/10 transition select-none has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
              counts && "cursor-pointer hover:ring-foreground/20",
              isActive && "bg-primary/5 shadow-sm ring-primary/50",
              isActive && counts && "hover:ring-primary/60",
            )}
            key={option.value}
          >
            <input
              checked={isActive}
              className="sr-only"
              disabled={!counts}
              name="instance-status"
              onChange={() => onChange?.(option.value)}
              type="radio"
              value={option.value}
            />
            {option.dot && (
              <span
                aria-hidden
                className={cn("size-2 rounded-full", option.dot)}
              />
            )}
            <span
              className={cn(
                "text-sm font-medium",
                !isActive && "text-muted-foreground",
              )}
            >
              {option.label}
            </span>
            {counts ? (
              <span
                className={cn(
                  "font-heading text-base font-semibold tabular-nums",
                  isActive ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {countFormat.format(counts[option.value])}
                {isPartial && "+"}
              </span>
            ) : (
              <span className="flex h-6 items-center">
                <Skeleton className="h-4 w-2.5 rounded-sm" />
              </span>
            )}
          </label>
        )
      })}
    </fieldset>
  )
}
