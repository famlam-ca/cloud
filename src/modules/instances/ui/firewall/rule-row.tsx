"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  IconArrowDown,
  IconArrowUp,
  IconDots,
  IconGripVertical,
  IconNetwork,
  IconPencil,
  IconServer2,
  IconTrash,
  IconWorld,
} from "@tabler/icons-react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Switch } from "@/components/ui/switch"
import type { EditableFirewallRule } from "@/modules/instances/schemas/firewall-rule"

import { ACTION_LABELS, describeSource, describeTraffic } from "./labels"

const SOURCE_ICONS = {
  any: IconWorld,
  cidr: IconNetwork,
  org: IconServer2,
} as const

export function FirewallRuleRow({
  isFirst,
  isLast,
  onDelete,
  onEdit,
  onMove,
  onToggle,
  position,
  readOnly,
  rule,
}: {
  isFirst: boolean
  isLast: boolean
  onDelete: () => void
  onEdit: () => void
  onMove: (direction: "down" | "up") => void
  onToggle: () => void
  position: number
  readOnly: boolean
  rule: EditableFirewallRule
}) {
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ disabled: readOnly, id: rule.id })

  const SourceIcon = SOURCE_ICONS[rule.sourceType]
  const traffic = describeTraffic(rule)
  const source = describeSource(rule)

  const summary = (
    <span
      className={cn(
        "grid min-w-0 flex-1 gap-1 text-left transition-opacity md:grid-cols-[4rem_minmax(0,10rem)_minmax(0,13rem)_minmax(0,1fr)] md:items-center md:gap-4",
        !rule.enabled && "opacity-50",
      )}
    >
      {!readOnly && <span className="sr-only">Edit rule {position}: </span>}
      <span className="flex min-w-0 items-center gap-2 md:contents">
        <Badge
          className="md:justify-self-start"
          variant={rule.action === "ACCEPT" ? "success" : "destructive"}
        >
          {ACTION_LABELS[rule.action]}
        </Badge>
        <span className="truncate font-mono text-sm">{traffic}</span>
      </span>
      <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
        <SourceIcon aria-hidden className="size-3.5 shrink-0" />
        <span
          className={cn("truncate", rule.sourceType === "cidr" && "font-mono")}
        >
          {source}
        </span>
      </span>
      {rule.comment ? (
        <span className="text-muted-foreground truncate text-sm">
          {rule.comment}
        </span>
      ) : (
        <span aria-hidden className="max-md:hidden" />
      )}
    </span>
  )

  return (
    <li
      className={cn(
        "bg-card flex items-center gap-2 px-(--card-spacing) py-3 md:gap-3",
        !readOnly && "hover:bg-muted/30 transition-colors",
        isDragging && "ring-foreground/10 relative z-10 shadow-lg ring-1",
      )}
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
      }}
    >
      {!readOnly && (
        <button
          {...attributes}
          {...listeners}
          aria-label={`Drag rule ${position} to reorder`}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/30 -ml-1 flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-md outline-none focus-visible:ring-2 active:cursor-grabbing"
          ref={setActivatorNodeRef}
          type="button"
        >
          <IconGripVertical className="size-4" />
        </button>
      )}

      <span className="text-muted-foreground w-5 shrink-0 text-center text-sm tabular-nums">
        {position}
      </span>

      {readOnly ? (
        summary
      ) : (
        <button
          className="focus-visible:ring-ring/30 flex min-w-0 flex-1 cursor-pointer rounded-md outline-none focus-visible:ring-2"
          onClick={onEdit}
          type="button"
        >
          {summary}
        </button>
      )}

      <Switch
        aria-label={`Rule ${position} enabled`}
        checked={rule.enabled}
        className="shrink-0"
        disabled={readOnly}
        onCheckedChange={onToggle}
      />

      {!readOnly && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={`Actions for rule ${position}`}
                className="-mr-2 shrink-0"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <IconDots className="text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onEdit}>
              <IconPencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isFirst} onClick={() => onMove("up")}>
              <IconArrowUp />
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isLast} onClick={() => onMove("down")}>
              <IconArrowDown />
              Move down
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onDelete} variant="destructive">
              <IconTrash />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  )
}
