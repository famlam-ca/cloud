"use client"

import type { Icon } from "@tabler/icons-react"
import {
  IconChevronLeft,
  IconChevronRight,
  IconSearch,
  IconX,
} from "@tabler/icons-react"
import type {
  ColumnDef,
  PaginationState,
  RowData,
  SortingState,
} from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { cn } from "cn"
import * as React from "react"

import type { DataTableFeatures } from "@/components/data-table/features"
import { features } from "@/components/data-table/features"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const ALL = "__all__"

export type AdminTableFilter<T extends RowData> = {
  id: string
  label: string
  options: { label: string; value: string }[]
  predicate: (row: T, value: string) => boolean
}

/**
 * Client-side table for admin lists: search, select filters, sorting and
 * paging. Platform data is small (friends and family), so every list is
 * loaded once and filtered here.
 */
export function AdminDataTable<T extends RowData>({
  columnClassName = {},
  columns,
  data,
  empty,
  filters = [],
  getRowId,
  noun,
  onRowClick,
  pageSize = 15,
  search,
  toolbar,
}: {
  columnClassName?: Record<string, string>
  // oxlint-disable-next-line typescript/no-explicit-any
  columns: ColumnDef<DataTableFeatures, T, any>[]
  data: T[]
  empty: { description: string; icon: Icon; title: string }
  filters?: AdminTableFilter<T>[]
  getRowId: (row: T) => string
  /** Singular, for the "3 of 10 users" count. */
  noun: string
  onRowClick?: (row: T) => void
  pageSize?: number
  search?: { placeholder: string; text: (row: T) => (string | null)[] }
  toolbar?: React.ReactNode
}) {
  const [query, setQuery] = React.useState("")
  const [filterValues, setFilterValues] = React.useState<
    Record<string, string>
  >({})
  const [sorting, setSorting] = React.useState<SortingState>([])
  const [pagination, setPagination] = React.useState<PaginationState>({
    pageIndex: 0,
    pageSize,
  })

  const resetPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }))

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    return data.filter((row) => {
      for (const filter of filters) {
        const value = filterValues[filter.id]
        if (value && value !== ALL && !filter.predicate(row, value)) {
          return false
        }
      }
      if (!needle || !search) return true
      return search
        .text(row)
        .some((text) => text?.toLowerCase().includes(needle))
    })
  }, [data, filterValues, filters, query, search])

  const table = useTable({
    columns,
    data: filtered,
    features,
    getRowId,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    state: { pagination, sorting },
  })

  const isFiltering =
    query.trim() !== "" ||
    Object.values(filterValues).some((value) => value && value !== ALL)

  function clearFilters() {
    setQuery("")
    setFilterValues({})
    resetPage()
  }

  const rows = table.getRowModel().rows
  const pageCount = table.getPageCount()
  const firstRow = pagination.pageIndex * pagination.pageSize + 1
  const lastRow = firstRow + rows.length - 1
  const plural = (n: number) => `${n} ${noun}${n === 1 ? "" : "s"}`

  if (data.length === 0) {
    return (
      <Empty className="bg-muted/20 border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <empty.icon />
          </EmptyMedia>
          <EmptyTitle>{empty.title}</EmptyTitle>
          <EmptyDescription>{empty.description}</EmptyDescription>
        </EmptyHeader>
        {toolbar ? <EmptyContent>{toolbar}</EmptyContent> : null}
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {search ? (
          <InputGroup className="sm:max-w-xs">
            <InputGroupAddon>
              <IconSearch />
            </InputGroupAddon>
            <InputGroupInput
              aria-label={search.placeholder}
              onChange={(e) => {
                setQuery(e.target.value)
                resetPage()
              }}
              placeholder={search.placeholder}
              value={query}
            />
            {query ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  size="icon-xs"
                >
                  <IconX />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        ) : null}
        {filters.map((filter) => {
          const value = filterValues[filter.id] ?? ALL

          return (
            <Select
              key={filter.id}
              onValueChange={(next) => {
                setFilterValues((prev) => ({
                  ...prev,
                  [filter.id]: next ?? ALL,
                }))
                resetPage()
              }}
              value={value}
            >
              <SelectTrigger
                aria-label={`Filter by ${filter.label.toLowerCase()}`}
                className="w-full sm:w-44"
              >
                <SelectValue>
                  {value === ALL
                    ? `All ${filter.label.toLowerCase()}`
                    : (filter.options.find((o) => o.value === value)?.label ??
                      value)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  All {filter.label.toLowerCase()}
                </SelectItem>
                {filter.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )
        })}
        <div className="flex items-center gap-2 sm:ml-auto">
          <p className="text-muted-foreground text-sm">
            {isFiltering
              ? `${filtered.length} of ${plural(data.length)}`
              : plural(data.length)}
          </p>
          {toolbar}
        </div>
      </div>

      <div className="bg-card rounded-lg border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    className={cn("px-3", columnClassName[header.column.id])}
                    key={header.id}
                  >
                    {header.isPlaceholder ? null : (
                      <table.FlexRender header={header} />
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map((row) => (
                <TableRow
                  className={cn(onRowClick && "cursor-pointer")}
                  key={row.id}
                  onClick={
                    onRowClick
                      ? (event) => {
                          // Let buttons, links and menus inside the row work.
                          const target = event.target as HTMLElement
                          if (target.closest("a,button,[role=menuitem]")) {
                            return
                          }
                          onRowClick(row.original)
                        }
                      : undefined
                  }
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      className={cn(
                        "px-3 py-2.5",
                        columnClassName[cell.column.id],
                      )}
                      key={cell.id}
                    >
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length}>
                  <Empty className="py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <IconSearch />
                      </EmptyMedia>
                      <EmptyTitle>No matches</EmptyTitle>
                      <EmptyDescription>
                        Nothing matches the current search and filters.
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        onClick={clearFilters}
                        size="sm"
                        variant="outline"
                      >
                        Clear filters
                      </Button>
                    </EmptyContent>
                  </Empty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm tabular-nums">
            {firstRow}-{lastRow} of {filtered.length}
          </p>
          <div className="flex items-center gap-2">
            <Button
              aria-label="Previous page"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
              size="icon"
              variant="outline"
            >
              <IconChevronLeft />
            </Button>
            <Button
              aria-label="Next page"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
              size="icon"
              variant="outline"
            >
              <IconChevronRight />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
