"use client"

import { IconSearch, IconX } from "@tabler/icons-react"
import type * as React from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import { SORTS, type SortKey } from "./sort"

/** Search, count and sort order above the rows. */
export function InstanceToolbar({
  count,
  disabled,
  onSearchChange,
  onSortChange,
  search,
  sort,
}: {
  count: React.ReactNode
  /** While the instances load there is nothing to search or sort yet. */
  disabled?: boolean
  onSearchChange?: (search: string) => void
  onSortChange?: (sort: SortKey) => void
  search: string
  sort: SortKey
}) {
  return (
    <div className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center">
      <InputGroup className="sm:max-w-xs">
        <InputGroupAddon>
          <IconSearch />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Search instances"
          disabled={disabled}
          onChange={(e) => onSearchChange?.(e.target.value)}
          placeholder="Search name, IP or image…"
          value={search}
        />
        {search && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              aria-label="Clear search"
              onClick={() => onSearchChange?.("")}
              size="icon-xs"
            >
              <IconX />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <div className="flex items-center gap-2 sm:ml-auto">
        <div
          aria-live="polite"
          className="mr-auto text-sm text-muted-foreground tabular-nums sm:mr-2"
        >
          {count}
        </div>
        <Select
          disabled={disabled}
          onValueChange={(value) => value && onSortChange?.(value as SortKey)}
          value={sort}
        >
          <SelectTrigger aria-label="Sort instances" className="w-40">
            <SelectValue>{SORTS[sort].label}</SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            {Object.entries(SORTS).map(([key, { label }]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
