"use client"

import type { DragEndEvent, Modifier } from "@dnd-kit/core"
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
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import {
  IconAlertTriangle,
  IconLock,
  IconPlus,
  IconShield,
} from "@tabler/icons-react"
import { cn } from "cn"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { CardFooter } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { plural } from "@/helpers/plural"
import type {
  EditableFirewallRule,
  FirewallRuleFields,
} from "@/modules/instances/schemas/firewall-rule"

import { DeleteFirewallRuleDialog } from "./delete-rule-dialog"
import { FirewallRuleDialog } from "./rule-dialog"
import { FirewallRuleRow } from "./rule-row"

export type FirewallRulePatch = Partial<FirewallRuleFields>

const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
})

type DialogState = { open: boolean; rule: EditableFirewallRule | null }

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

export function FirewallRuleEditor({
  dndId,
  emptyDescription,
  error,
  footerClassName,
  onCreate,
  onDelete,
  onReorder,
  onUpdate,
  readOnly = false,
  rules,
}: {
  dndId: string
  emptyDescription: string
  error?: string | null
  footerClassName?: string
  onCreate: (fields: FirewallRuleFields) => Promise<unknown>
  onDelete: (id: string) => Promise<unknown>
  onReorder: (orderedIds: string[]) => void
  onUpdate: (id: string, patch: FirewallRulePatch) => Promise<unknown>
  readOnly?: boolean
  rules: EditableFirewallRule[]
}) {
  const [ruleDialog, setRuleDialog] = React.useState<DialogState>({
    open: false,
    rule: null,
  })
  const [deleteDialog, setDeleteDialog] = React.useState<DialogState>({
    open: false,
    rule: null,
  })
  const [toggleError, setToggleError] = React.useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const orderedIds = React.useMemo(() => rules.map((rule) => rule.id), [rules])
  const disabledCount = rules.filter((rule) => !rule.enabled).length

  function reorder(next: string[]) {
    setToggleError(null)
    onReorder(next)
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const from = orderedIds.indexOf(String(active.id))
    const to = orderedIds.indexOf(String(over.id))
    reorder(arrayMove(orderedIds, from, to))
  }

  function move(index: number, direction: "down" | "up") {
    const target = direction === "up" ? index - 1 : index + 1
    if (target < 0 || target >= orderedIds.length) return
    reorder(arrayMove(orderedIds, index, target))
  }

  function toggle(rule: EditableFirewallRule) {
    setToggleError(null)
    onUpdate(rule.id, { enabled: !rule.enabled }).catch((err: unknown) => {
      setToggleError(
        `Couldn't turn the rule ${rule.enabled ? "off" : "on"}: ${errorMessage(err)}`,
      )
    })
  }

  function openCreate() {
    setRuleDialog({ open: true, rule: null })
  }

  const shownError = toggleError ?? error

  return (
    <>
      {shownError && (
        <div className="px-(--card-spacing)">
          <Alert variant="destructive">
            <IconAlertTriangle />
            <AlertTitle>The change was not saved</AlertTitle>
            <AlertDescription>{shownError}</AlertDescription>
          </Alert>
        </div>
      )}

      {rules.length === 0 ? (
        <div className="px-(--card-spacing)">
          <Empty className="border border-dashed bg-muted/40 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IconShield />
              </EmptyMedia>
              <EmptyTitle>No rules yet</EmptyTitle>
              <EmptyDescription>{emptyDescription}</EmptyDescription>
            </EmptyHeader>
            {!readOnly && (
              <EmptyContent>
                <Button onClick={openCreate} size="sm">
                  <IconPlus />
                  Add rule
                </Button>
              </EmptyContent>
            )}
          </Empty>
        </div>
      ) : (
        <>
          <DndContext
            collisionDetection={closestCenter}
            id={dndId}
            modifiers={[restrictToVerticalAxis]}
            onDragEnd={handleDragEnd}
            sensors={sensors}
          >
            <SortableContext
              items={orderedIds}
              strategy={verticalListSortingStrategy}
            >
              <ol aria-label="Firewall rules" className="divide-y border-t">
                {rules.map((rule, index) => (
                  <FirewallRuleRow
                    isFirst={index === 0}
                    isLast={index === rules.length - 1}
                    key={rule.id}
                    onDelete={() => setDeleteDialog({ open: true, rule })}
                    onEdit={() => setRuleDialog({ open: true, rule })}
                    onMove={(direction) => move(index, direction)}
                    onToggle={() => toggle(rule)}
                    position={index + 1}
                    readOnly={readOnly}
                    rule={rule}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>

          <CardFooter
            className={cn(
              "flex-wrap justify-between gap-x-4 gap-y-2 py-3 text-xs text-muted-foreground",
              footerClassName,
            )}
          >
            {readOnly ? (
              <span className="flex items-center gap-2">
                <IconLock className="size-4 shrink-0" />
                You can view these rules but not change them.
              </span>
            ) : (
              <Button onClick={openCreate} size="sm" variant="outline">
                <IconPlus />
                Add rule
              </Button>
            )}
            <span>
              {plural(rules.length, "rule")}
              {disabledCount > 0 && ` · ${disabledCount} off`}
            </span>
          </CardFooter>
        </>
      )}

      {!readOnly && (
        <>
          <FirewallRuleDialog
            onOpenChange={(open) =>
              setRuleDialog((prev) => ({ ...prev, open }))
            }
            onSubmit={({ changes, fields }) => {
              const editing = ruleDialog.rule
              return editing
                ? onUpdate(editing.id, changes)
                : onCreate({ ...fields, enabled: true })
            }}
            open={ruleDialog.open}
            rule={ruleDialog.rule}
          />
          <DeleteFirewallRuleDialog
            onConfirm={(rule) => onDelete(rule.id)}
            onOpenChange={(open) =>
              setDeleteDialog((prev) => ({ ...prev, open }))
            }
            open={deleteDialog.open}
            rule={deleteDialog.rule}
          />
        </>
      )}
    </>
  )
}
