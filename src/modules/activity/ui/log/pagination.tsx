"use client"

import {
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
} from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ACTIVITY_LOG_PAGE_SIZES } from "@/modules/activity/helpers/log"

interface ActivityLogPaginationProps {
  disabled?: boolean
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
  page: number
  pageCount: number
  pageSize: number
  total: number
}

export function ActivityLogPagination({
  disabled = false,
  onPageChange,
  onPageSizeChange,
  page,
  pageCount,
  pageSize,
  total,
}: ActivityLogPaginationProps) {
  const first = (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  const canPrevious = !disabled && page > 1
  const canNext = !disabled && page < pageCount

  return (
    <nav
      aria-label="Activity pages"
      className="flex items-center justify-between gap-4 border-t px-4 py-3"
    >
      <p className="text-muted-foreground hidden text-sm tabular-nums sm:block">
        {first}–{last} of {total}
      </p>
      <div className="flex flex-1 items-center justify-between gap-4 sm:flex-none sm:justify-end sm:gap-6">
        <div className="flex items-center gap-2">
          <p className="hidden text-sm font-medium md:block">Rows per page</p>
          <Select
            disabled={disabled}
            onValueChange={(value) => value && onPageSizeChange(Number(value))}
            value={String(pageSize)}
          >
            <SelectTrigger aria-label="Rows per page" className="h-9 w-18">
              <SelectValue>{pageSize}</SelectValue>
            </SelectTrigger>
            <SelectContent side="top">
              {ACTIVITY_LOG_PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-sm font-medium tabular-nums">
          Page {page} of {pageCount}
        </p>
        <div className="flex items-center gap-2">
          <Button
            className="hidden sm:flex"
            disabled={!canPrevious}
            onClick={() => onPageChange(1)}
            size="icon-sm"
            variant="outline"
          >
            <span className="sr-only">First page</span>
            <IconChevronsLeft />
          </Button>
          <Button
            disabled={!canPrevious}
            onClick={() => onPageChange(page - 1)}
            size="icon-sm"
            variant="outline"
          >
            <span className="sr-only">Previous page</span>
            <IconChevronLeft />
          </Button>
          <Button
            disabled={!canNext}
            onClick={() => onPageChange(page + 1)}
            size="icon-sm"
            variant="outline"
          >
            <span className="sr-only">Next page</span>
            <IconChevronRight />
          </Button>
          <Button
            className="hidden sm:flex"
            disabled={!canNext}
            onClick={() => onPageChange(pageCount)}
            size="icon-sm"
            variant="outline"
          >
            <span className="sr-only">Last page</span>
            <IconChevronsRight />
          </Button>
        </div>
      </div>
    </nav>
  )
}
