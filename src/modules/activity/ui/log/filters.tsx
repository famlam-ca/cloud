"use client"

import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { ActivityLogParams } from "@/modules/activity/helpers/log"
import type { ActivityCategory } from "@/modules/activity/schemas/activity"
import { activityCategoryLabels } from "@/modules/activity/schemas/activity"

const ALL = "__all__" as const

const CATEGORY_ITEMS: {
  label: string
  value: ActivityCategory | typeof ALL
}[] = [
  { label: "All categories", value: ALL },
  ...(Object.keys(activityCategoryLabels) as ActivityCategory[])
    .map((category) => ({
      label: activityCategoryLabels[category],
      value: category,
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label)),
]

interface ActivityLogFiltersBarProps {
  canAudit: boolean
  filters: Pick<ActivityLogParams, "category" | "onlyMine">
  onChange: (filters: Pick<ActivityLogParams, "category" | "onlyMine">) => void
}

export function ActivityLogFiltersBar({
  canAudit,
  filters,
  onChange,
}: ActivityLogFiltersBarProps) {
  const switchId = React.useId()

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <SearchableSelect
        aria-label="Filter by category"
        className="w-full sm:w-52"
        emptyMessage="No matching categories."
        items={CATEGORY_ITEMS}
        onValueChange={(value) =>
          onChange({
            ...filters,
            category: value === ALL ? null : value,
          })
        }
        searchPlaceholder="Search categories…"
        value={filters.category ?? ALL}
      />
      {canAudit && (
        <div className="flex items-center gap-2 sm:ml-auto">
          <Switch
            checked={filters.onlyMine}
            id={switchId}
            onCheckedChange={(onlyMine) => onChange({ ...filters, onlyMine })}
            size="sm"
          />
          <Label className="text-sm font-normal" htmlFor={switchId}>
            Only my activity
          </Label>
        </div>
      )}
    </div>
  )
}
