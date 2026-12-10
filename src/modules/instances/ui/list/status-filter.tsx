"use client"

import { cn } from "cn"

import type { InstanceStatusGroup } from "@/modules/instances/helpers/status"

export type StatusFilterValue = "all" | InstanceStatusGroup

const OPTIONS: { dot?: string; label: string; value: StatusFilterValue }[] = [
  { label: "All", value: "all" },
  { dot: "bg-green-500", label: "Running", value: "running" },
  { dot: "bg-gray-500", label: "Stopped", value: "stopped" },
  { dot: "bg-amber-500 animate-pulse", label: "In progress", value: "busy" },
  { dot: "bg-destructive", label: "Failed", value: "failed" },
]

export function StatusFilter({
  counts,
  onChange,
  value,
}: {
  counts: Record<StatusFilterValue, number>
  onChange: (value: StatusFilterValue) => void
  value: StatusFilterValue
}) {
  const visible = OPTIONS.filter(
    (option) =>
      option.value === "all" ||
      option.value === "running" ||
      option.value === "stopped" ||
      counts[option.value] > 0 ||
      option.value === value,
  )

  return (
    <fieldset className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 scrollbar-none">
      <legend className="sr-only">Filter by status</legend>
      {visible.map((option) => {
        const isActive = option.value === value
        return (
          <label
            className={cn(
              "bg-card ring-foreground/10 hover:ring-foreground/20 has-focus-visible:ring-ring/50 flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2 ring-1 transition select-none has-focus-visible:ring-[3px]",
              isActive &&
                "ring-primary/50 hover:ring-primary/60 bg-primary/5 shadow-sm",
            )}
            key={option.value}
          >
            <input
              checked={isActive}
              className="sr-only"
              name="instance-status"
              onChange={() => onChange(option.value)}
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
            <span
              className={cn(
                "font-heading text-base font-semibold tabular-nums",
                isActive ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {counts[option.value]}
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
