"use client"

import {
  IconChevronLeft,
  IconChevronRight,
  IconSearch,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import type { PaginationState, SortingState } from "@tanstack/react-table"
import { useTable } from "@tanstack/react-table"
import { cn } from "cn"
import * as React from "react"

import { features } from "@/components/data-table/features"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

import { roleLabel } from "../helpers/permission-meta"
import { MemberAccessSheet } from "./member-access-sheet"
import {
  MEMBER_COLUMN_CLASS,
  memberColumns,
  memberRoles,
} from "./members-columns"

const ALL_ROLES = "all"
const PAGE_SIZE = 10

export function MembersList() {
  const [members] = api.access.members.useSuspenseQuery()
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  const [search, setSearch] = React.useState("")
  const [roleFilter, setRoleFilter] = React.useState(ALL_ROLES)
  const [sorting, setSorting] = React.useState<SortingState>([])
  const [pagination, setPagination] = React.useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  })

  const selected = members.find((member) => member.id === selectedId) ?? null

  const roleOptions = React.useMemo(
    () =>
      [...new Set(members.flatMap((member) => memberRoles(member.role)))]
        .map((value) => ({ label: roleLabel(value), value }))
        .toSorted((a, b) => a.label.localeCompare(b.label)),
    [members],
  )

  const filtered = React.useMemo(() => {
    const query = search.trim().toLowerCase()
    return members.filter(
      (member) =>
        (roleFilter === ALL_ROLES ||
          memberRoles(member.role).includes(roleFilter)) &&
        (!query ||
          member.name.toLowerCase().includes(query) ||
          member.email.toLowerCase().includes(query)),
    )
  }, [members, roleFilter, search])

  const columns = React.useMemo(
    () => memberColumns({ onOpen: setSelectedId }),
    [],
  )

  const table = useTable({
    columns,
    data: filtered,
    features,
    getRowId: (row) => row.id,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    state: { pagination, sorting },
  })

  const isFiltering = search.trim() !== "" || roleFilter !== ALL_ROLES

  function clearFilters() {
    setSearch("")
    setRoleFilter(ALL_ROLES)
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }

  const rows = table.getRowModel().rows
  const pageCount = table.getPageCount()
  const firstRow = pagination.pageIndex * pagination.pageSize + 1
  const lastRow = firstRow + rows.length - 1

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Organization members</CardTitle>
          <CardDescription>
            Everyone in this organization, their base role, and any extra access
            granted on top of it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {members.length === 0 ? (
            <Empty className="bg-muted/40 border border-dashed py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconUsers />
                </EmptyMedia>
                <EmptyTitle>No members yet</EmptyTitle>
                <EmptyDescription>
                  Invite people to this organization to see them here.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <InputGroup className="sm:max-w-xs">
                  <InputGroupAddon>
                    <IconSearch />
                  </InputGroupAddon>
                  <InputGroupInput
                    aria-label="Search members"
                    onChange={(e) => {
                      setSearch(e.target.value)
                      setPagination((p) => ({ ...p, pageIndex: 0 }))
                    }}
                    placeholder="Search name or email…"
                    value={search}
                  />
                  {search ? (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        aria-label="Clear search"
                        onClick={() => setSearch("")}
                        size="icon-xs"
                      >
                        <IconX />
                      </InputGroupButton>
                    </InputGroupAddon>
                  ) : null}
                </InputGroup>
                <Select
                  onValueChange={(value) => {
                    setRoleFilter(value ?? ALL_ROLES)
                    setPagination((p) => ({ ...p, pageIndex: 0 }))
                  }}
                  value={roleFilter}
                >
                  <SelectTrigger
                    aria-label="Filter by role"
                    className="w-full sm:w-40"
                  >
                    <SelectValue>
                      {roleFilter === ALL_ROLES
                        ? "All roles"
                        : roleLabel(roleFilter)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_ROLES}>All roles</SelectItem>
                    {roleOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground text-sm sm:ml-auto">
                  {isFiltering
                    ? `${filtered.length} of ${plural(members.length, "member")}`
                    : plural(members.length, "member")}
                </p>
              </div>

              <div className="overflow-hidden rounded-lg border">
                <Table>
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                          <TableHead
                            className={cn(
                              "px-3",
                              MEMBER_COLUMN_CLASS[header.column.id],
                            )}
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
                        <TableRow key={row.id}>
                          {row.getVisibleCells().map((cell) => (
                            <TableCell
                              className={cn(
                                "px-3 py-2.5",
                                MEMBER_COLUMN_CLASS[cell.column.id],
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
                          <Empty className="bg-muted/40 border border-dashed py-10">
                            <EmptyHeader>
                              <EmptyMedia variant="icon">
                                <IconSearch />
                              </EmptyMedia>
                              <EmptyTitle>No matching members</EmptyTitle>
                              <EmptyDescription>
                                Try a different name, email or role.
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
                    {firstRow}–{lastRow} of {filtered.length}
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
            </>
          )}
        </CardContent>
      </Card>

      <MemberAccessSheet
        member={selected}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null)
        }}
      />
    </>
  )
}
