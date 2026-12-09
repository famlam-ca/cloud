"use client"

import * as React from "react"

import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import type { ActivityLogParams } from "@/modules/activity/helpers/log"
import type { ActivityCategory } from "@/modules/activity/schemas/activity"
import { activityCategoryLabels } from "@/modules/activity/schemas/activity"

const ALL = "__all__"

const CATEGORIES = (
  Object.keys(activityCategoryLabels) as ActivityCategory[]
).toSorted((a, b) =>
  activityCategoryLabels[a].localeCompare(activityCategoryLabels[b]),
)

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
      <Select
        onValueChange={(value) =>
          onChange({
            ...filters,
            category:
              !value || value === ALL ? null : (value as ActivityCategory),
          })
        }
        value={filters.category ?? ALL}
      >
        <SelectTrigger
          aria-label="Filter by category"
          className="w-full sm:w-52"
        >
          <SelectValue>
            {filters.category
              ? activityCategoryLabels[filters.category]
              : "All categories"}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All categories</SelectItem>
          {CATEGORIES.map((category) => (
            <SelectItem key={category} value={category}>
              {activityCategoryLabels[category]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
