"use client"

import type { DragEndEvent } from "@dnd-kit/core"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronUp,
  IconGripVertical,
  IconPlus,
  IconPower,
  IconTrash,
} from "@tabler/icons-react"
import { cn } from "cn"
import * as React from "react"

import { Hint } from "@/components/hint"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useIsMobile } from "@/hooks/use-mobile"
import type {
  EditableFirewallRule,
  FirewallRuleFields,
} from "@/modules/instances/schemas/firewall-rule"
import {
  firewallRuleActionEnum,
  firewallRuleProtocolEnum,
  firewallRuleSourceTypeEnum,
} from "@/server/db/schema"

export type FirewallRulePatch = Partial<FirewallRuleFields>

/** What a new rule starts as when "Add rule" is clicked. */
export const DEFAULT_NEW_FIREWALL_RULE = {
  action: "ACCEPT",
  enabled: true,
  protocol: "tcp",
  sourceType: "any",
} as const satisfies Partial<FirewallRuleFields>

function FieldLabel({
  children,
  htmlFor,
  required,
}: {
  children: React.ReactNode
  htmlFor: string
  required?: boolean
}) {
  return (
    <Label
      className="bg-card text-foreground absolute top-0 left-2 z-1 block -translate-y-1/2 px-1 pr-2.5 text-[10px]"
      htmlFor={htmlFor}
    >
      {children}
      {required && <span className="text-destructive absolute -top-1">*</span>}
    </Label>
  )
}

function FirewallRuleRow({
  isFirst,
  isLast,
  onChange,
  onDelete,
  onMove,
  readOnly,
  rule,
}: {
  isFirst: boolean
  isLast: boolean
  onChange: (patch: FirewallRulePatch) => void
  onDelete: () => void
  onMove: (direction: "up" | "down") => void
  readOnly: boolean
  rule: EditableFirewallRule
}) {
  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ disabled: readOnly, id: rule.id })
  const isMobile = useIsMobile()
  const fieldId = React.useId()

  const [draftComment, setDraftComment] = React.useState(rule.comment ?? "")
  const [draftSourceType, setDraftSourceType] = React.useState(rule.sourceType)
  const [draftSourceCidr, setDraftSourceCidr] = React.useState(
    rule.sourceCidr ?? "",
  )
  const [draftPortRange, setDraftPortRange] = React.useState(
    rule.portRange ?? "",
  )

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setDraftComment(rule.comment ?? "")
  }, [rule.comment])

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setDraftSourceType(rule.sourceType)
    setDraftSourceCidr(rule.sourceCidr ?? "")
  }, [rule.sourceType, rule.sourceCidr])

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setDraftPortRange(rule.portRange ?? "")
  }, [rule.portRange])

  function handleSourceTypeChange(
    next: EditableFirewallRule["sourceType"] | null,
  ) {
    if (next === null) return

    setDraftSourceType(next)

    if (next !== "cidr") onChange({ sourceCidr: null, sourceType: next })
  }

  function commitComment() {
    const trimmed = draftComment.trim()
    if (trimmed !== (rule.comment ?? "")) {
      onChange({ comment: trimmed || null })
    }
  }

  function commitCidr() {
    const trimmed = draftSourceCidr.trim()
    if (draftSourceType === "cidr" && trimmed && trimmed !== rule.sourceCidr) {
      onChange({ sourceCidr: trimmed, sourceType: "cidr" })
    }
  }

  function commitPortRange() {
    const trimmed = draftPortRange.trim()
    if (trimmed !== (rule.portRange ?? "")) {
      onChange({ portRange: trimmed || null })
    }
  }

  function commitOnEnter(commit: () => void) {
    return (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault()
        commit()
      }
    }
  }

  const style = {
    opacity: isDragging ? 0.5 : 1,
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    // TODO: make UI better and mobile friendly
    <Card className="relative p-4" ref={setNodeRef} style={style}>
      <div className="flex items-center gap-3">
        {!readOnly && (
          <div className="flex flex-col items-center gap-2 pt-1">
            <button
              {...attributes}
              {...listeners}
              aria-label="Drag to reorder"
              className={cn(
                "text-muted-foreground hover:text-foreground cursor-grab touch-none active:cursor-grabbing",
                isMobile && "hidden",
              )}
              type="button"
            >
              <IconGripVertical className="size-5" />
            </button>
            <button
              aria-label="Move rule up"
              className="text-muted-foreground hover:text-foreground cursor-pointer disabled:cursor-default disabled:opacity-30"
              disabled={isFirst}
              onClick={() => onMove("up")}
              type="button"
            >
              <IconChevronUp className="size-4" />
            </button>
            <button
              aria-label="Move rule down"
              className="text-muted-foreground hover:text-foreground cursor-pointer disabled:cursor-default disabled:opacity-30"
              disabled={isLast}
              onClick={() => onMove("down")}
              type="button"
            >
              <IconChevronDown className="size-4" />
            </button>
          </div>
        )}

        <div className="flex-1 space-y-3">
          <Input
            className="text-foreground/70 border-none bg-transparent placeholder:underline placeholder:underline-offset-5 focus-visible:ring-0"
            onBlur={commitComment}
            onChange={(e) => setDraftComment(e.target.value)}
            onKeyDown={commitOnEnter(commitComment)}
            placeholder={readOnly ? "No description" : "Add description"}
            readOnly={readOnly}
            value={draftComment}
          />

          <div className="flex flex-wrap items-center gap-3 pl-3">
            <Select
              disabled={readOnly}
              onValueChange={(val) =>
                onChange({ action: val as EditableFirewallRule["action"] })
              }
              value={rule.action}
            >
              <div className="group relative">
                <FieldLabel htmlFor={`${fieldId}-action`} required>
                  Action
                </FieldLabel>
                <SelectTrigger
                  className="bg-transparent! w-28 hover:cursor-pointer hover:bg-transparent!"
                  id={`${fieldId}-action`}
                >
                  <SelectValue>
                    {(value: string | null) => value?.toUpperCase()}
                  </SelectValue>
                </SelectTrigger>
              </div>
              <SelectContent>
                {firewallRuleActionEnum.enumValues.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              disabled={readOnly}
              onValueChange={handleSourceTypeChange}
              value={draftSourceType}
            >
              <div className="group relative">
                <FieldLabel htmlFor={`${fieldId}-source-type`} required>
                  Source
                </FieldLabel>
                <SelectTrigger
                  className="bg-transparent! w-36 hover:cursor-pointer hover:bg-transparent!"
                  id={`${fieldId}-source-type`}
                >
                  <SelectValue>
                    {(value: string | null) => value?.toUpperCase()}
                  </SelectValue>
                </SelectTrigger>
              </div>
              <SelectContent>
                {firewallRuleSourceTypeEnum.enumValues.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v.toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {draftSourceType === "cidr" && (
              <div className="group relative">
                <FieldLabel htmlFor={`${fieldId}-source-cidr`} required>
                  Source CIDR
                </FieldLabel>
                <Input
                  className="bg-transparent! w-44"
                  id={`${fieldId}-source-cidr`}
                  onBlur={commitCidr}
                  onChange={(e) => setDraftSourceCidr(e.target.value)}
                  onKeyDown={commitOnEnter(commitCidr)}
                  placeholder="203.0.113.0/24"
                  readOnly={readOnly}
                  value={draftSourceCidr}
                />
              </div>
            )}

            <Select
              disabled={readOnly}
              onValueChange={(v) =>
                onChange({ protocol: v as EditableFirewallRule["protocol"] })
              }
              value={rule.protocol}
            >
              <div className="group relative">
                <FieldLabel htmlFor={`${fieldId}-protocol`} required>
                  Protocol
                </FieldLabel>
                <SelectTrigger
                  className="bg-transparent! w-28 hover:cursor-pointer hover:bg-transparent!"
                  id={`${fieldId}-protocol`}
                >
                  <SelectValue>
                    {(value: string | null) => value?.toUpperCase()}
                  </SelectValue>
                </SelectTrigger>
              </div>
              <SelectContent>
                {firewallRuleProtocolEnum.enumValues.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v.toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {rule.protocol !== "icmp" && (
              <div className="group relative">
                <FieldLabel htmlFor={`${fieldId}-port-range`}>
                  Port or range
                </FieldLabel>
                <Input
                  className="bg-transparent! w-40"
                  id={`${fieldId}-port-range`}
                  onBlur={commitPortRange}
                  onChange={(e) => setDraftPortRange(e.target.value)}
                  onKeyDown={commitOnEnter(commitPortRange)}
                  placeholder={readOnly ? "All ports" : "80 or 8000-8080"}
                  readOnly={readOnly}
                  value={draftPortRange}
                />
              </div>
            )}
          </div>
        </div>

        {readOnly ? (
          <IconPower
            aria-label={rule.enabled ? "Enabled" : "Disabled"}
            className={cn(
              "text-muted-foreground size-5 shrink-0",
              rule.enabled && "stroke-green-500",
            )}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 pt-1">
            <Hint
              label={rule.enabled ? "Disable Rule" : "Enable Rule"}
              render={
                <Button
                  className="group/disable text-muted-foreground hover:text-destructive"
                  onClick={() => onChange({ enabled: !rule.enabled })}
                  size="icon"
                  variant="ghost"
                >
                  <IconPower
                    className={cn(
                      "size-5 transition",
                      rule.enabled
                        ? "group-hover/disable:stroke-destructive stroke-green-500"
                        : "group-hover/disable:stroke-green-500",
                    )}
                  />
                </Button>
              }
              side="left"
            />
            <Hint
              label="Remove Rule"
              render={
                <Button
                  className="text-muted-foreground hover:text-destructive"
                  onClick={onDelete}
                  size="icon"
                  variant="ghost"
                >
                  <IconTrash className="size-5" />
                </Button>
              }
              side="left"
            />
          </div>
        )}
      </div>
    </Card>
  )
}

/**
 * The ordered list of firewall rules with inline editing. Used for an
 * instance's own rules and for security group rules: the caller owns the data
 * and the mutations, this only renders and reports changes.
 *
 * Text fields keep a local draft and commit on blur or Enter. Order changes
 * come from drag and drop or the up/down buttons and are reported as the full
 * new order of ids.
 */
export function FirewallRuleEditor({
  dndId,
  error,
  onCreate,
  onDelete,
  onReorder,
  onUpdate,
  readOnly = false,
  rules,
}: {
  /** Stable id for the drag and drop context (needed for SSR). */
  dndId: string
  /** Why the last change failed; shown above the rules until the next try. */
  error?: string | null
  onCreate: () => void
  onDelete: (id: string) => void
  onReorder: (orderedIds: string[]) => void
  onUpdate: (id: string, patch: FirewallRulePatch) => void
  readOnly?: boolean
  rules: EditableFirewallRule[]
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const orderedIds = React.useMemo(() => rules.map((rule) => rule.id), [rules])

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event

    if (!over || active.id === over.id) return

    const oldIndex = orderedIds.indexOf(String(active.id))
    const newIndex = orderedIds.indexOf(String(over.id))
    const next = [...orderedIds]
    next.splice(oldIndex, 1)
    next.splice(newIndex, 0, String(active.id))
    onReorder(next)
  }

  function moveRule(index: number, direction: "up" | "down") {
    const targetIndex = direction === "up" ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= rules.length) return

    const next = [...orderedIds]
    ;[next[index], next[targetIndex]] = [next[targetIndex], next[index]]
    onReorder(next)
  }

  if (readOnly && rules.length === 0) {
    return (
      <Empty className="bg-muted/40 border border-dashed p-10">
        <EmptyHeader>
          <EmptyTitle>No rules</EmptyTitle>
          <EmptyDescription>
            There are no firewall rules here yet.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>The change was not saved</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DndContext
        collisionDetection={closestCenter}
        id={dndId}
        onDragEnd={handleDragEnd}
        sensors={sensors}
      >
        <SortableContext
          items={orderedIds}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-4">
            {rules.map((rule, idx) => (
              <FirewallRuleRow
                isFirst={idx === 0}
                isLast={idx === rules.length - 1}
                key={rule.id}
                onChange={(patch) => onUpdate(rule.id, patch)}
                onDelete={() => onDelete(rule.id)}
                onMove={(dir) => moveRule(idx, dir)}
                readOnly={readOnly}
                rule={rule}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {!readOnly && (
        <button
          aria-label="Add rule"
          className="w-full cursor-pointer"
          onClick={onCreate}
          type="button"
        >
          <Empty className="bg-muted/40 border border-dashed p-10">
            <EmptyContent>
              <p className="text-muted-foreground flex gap-2 text-lg">
                <IconPlus /> Add rule
              </p>
            </EmptyContent>
          </Empty>
        </button>
      )}
    </div>
  )
}
