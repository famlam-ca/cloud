"use client"

import {
  IconCopy,
  IconDots,
  IconEye,
  IconShieldLock,
} from "@tabler/icons-react"
import { createColumnHelper } from "@tanstack/react-table"
import type { inferRouterOutputs } from "@trpc/server"
import { cn } from "cn"
import { toast } from "sonner"

import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableFeatures } from "@/components/data-table/features"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { initials } from "@/helpers/initials"
import { plural } from "@/helpers/plural"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import type { AppRouter } from "@/server/api/root"

import { roleLabel } from "../helpers/permission-meta"

export type MemberRow =
  inferRouterOutputs<AppRouter>["access"]["members"][number]

export function memberRoles(role: string): string[] {
  return role
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
}

const ROLE_BADGE_CLASS: Record<string, string> = {
  admin: "",
  owner: "bg-primary/10 text-primary dark:bg-primary/20",
}

export function RoleBadges({ role }: { role: string }) {
  return (
    <div className="flex flex-wrap gap-1">
      {memberRoles(role).map((part) => (
        <Badge
          className={cn(ROLE_BADGE_CLASS[part])}
          key={part}
          variant={
            part === "admin"
              ? "secondary"
              : part === "owner"
                ? "default"
                : "outline"
          }
        >
          {roleLabel(part)}
        </Badge>
      ))}
    </div>
  )
}

function ActionsCell({
  member,
  onOpen,
}: {
  member: MemberRow
  onOpen: (id: string) => void
}) {
  const { copyToClipboard } = useCopyToClipboard()

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={`Actions for ${member.name}`}
              size="icon"
              variant="ghost"
            />
          }
        >
          <IconDots className="text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{member.name}</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onOpen(member.id)}>
              {member.manageable ? <IconShieldLock /> : <IconEye />}
              {member.manageable ? "Manage access" : "View access"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                await copyToClipboard(member.email)
                toast.success("Email copied")
              }}
            >
              <IconCopy />
              Copy email
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

const columnHelper = createColumnHelper<DataTableFeatures, MemberRow>()

export function memberColumns({ onOpen }: { onOpen: (id: string) => void }) {
  return columnHelper.columns([
    columnHelper.accessor("name", {
      cell: ({ row }) => {
        const member = row.original
        return (
          <button
            className="group/member flex min-w-0 items-center gap-3 text-left outline-none"
            onClick={() => onOpen(member.id)}
            type="button"
          >
            <Avatar className="size-9">
              <AvatarImage alt={member.name} src={member.image ?? undefined} />
              <AvatarFallback>{initials(member.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="truncate font-medium group-hover/member:underline group-focus-visible/member:underline">
                {member.name}
              </div>
              <div className="text-muted-foreground truncate text-xs">
                {member.email}
              </div>
              {/* Role moves under the name on phones, where its column is hidden. */}
              <div className="mt-1 sm:hidden">
                <RoleBadges role={member.role} />
              </div>
            </div>
          </button>
        )
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Member" />
      ),
      sortFn: "text",
    }),
    columnHelper.accessor("role", {
      cell: ({ row }) => <RoleBadges role={row.original.role} />,
      enableSorting: false,
      header: () => <div>Role</div>,
    }),
    columnHelper.display({
      cell: ({ row }) => {
        const { bindingCount, overrideCount } = row.original
        if (bindingCount === 0 && overrideCount === 0) {
          return (
            <span className="text-muted-foreground text-xs">Role only</span>
          )
        }
        return (
          <div className="flex flex-wrap gap-1">
            {bindingCount > 0 ? (
              <Badge variant="outline">
                {plural(bindingCount, "extra role")}
              </Badge>
            ) : null}
            {overrideCount > 0 ? (
              <Badge variant="outline">
                {plural(overrideCount, "override")}
              </Badge>
            ) : null}
          </div>
        )
      },
      header: () => <div>Additional access</div>,
      id: "access",
    }),
    columnHelper.display({
      cell: ({ row }) => <ActionsCell member={row.original} onOpen={onOpen} />,
      header: () => <span className="sr-only">Actions</span>,
      id: "actions",
    }),
  ])
}

/** Columns that drop out below the `sm` breakpoint; see `RoleBadges` in the name cell. */
export const MEMBER_COLUMN_CLASS: Record<string, string> = {
  access: "hidden md:table-cell",
  actions: "w-12",
  role: "hidden sm:table-cell",
}
