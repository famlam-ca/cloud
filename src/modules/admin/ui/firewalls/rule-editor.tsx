"use client"

import * as React from "react"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import { useDebouncedReorder } from "@/modules/instances/hooks/use-debounced-reorder"
import type {
  EditableFirewallRule,
  FirewallRuleFields,
} from "@/modules/instances/schemas/firewall-rule"
import type { FirewallRulePatch } from "@/modules/instances/ui/firewall/rule-editor"
import { FirewallRuleEditor } from "@/modules/instances/ui/firewall/rule-editor"

export interface RuleCache<T extends EditableFirewallRule> {
  cancel: () => Promise<void>
  get: () => T[] | undefined
  set: (update: (rules: T[]) => T[]) => void
}

export function AdminRuleEditor<T extends EditableFirewallRule>({
  cache,
  dndId,
  emptyDescription,
  footerClassName,
  onCreate,
  onDelete,
  onReorder,
  onUpdate,
  readOnly = false,
  refresh,
  rules,
}: {
  cache: RuleCache<T>
  dndId: string
  emptyDescription: string
  footerClassName?: string
  onCreate: (fields: FirewallRuleFields) => Promise<unknown>
  onDelete: (id: string) => Promise<unknown>
  onReorder: (orderedIds: string[]) => Promise<unknown>
  onUpdate: (id: string, patch: FirewallRulePatch) => Promise<unknown>
  readOnly?: boolean
  refresh: () => Promise<unknown>
  rules: T[]
}) {
  const [reorderError, setReorderError] = React.useState<string | null>(null)

  const restore = (previous: T[] | undefined) => {
    if (previous) cache.set(() => previous)
  }

  async function update(id: string, patch: FirewallRulePatch) {
    await cache.cancel()
    const previous = cache.get()
    cache.set((old) =>
      old.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
    )
    try {
      await onUpdate(id, patch)
    } catch (error) {
      restore(previous)
      throw error
    } finally {
      await refresh()
    }
  }

  const reorder = useDebouncedReorder({
    apply(orderedIds) {
      setReorderError(null)
      void cache.cancel()
      const previous = cache.get()
      cache.set((old) => {
        const byId = new Map(old.map((rule) => [rule.id, rule]))
        return orderedIds.flatMap((id, idx) => {
          const rule = byId.get(id)
          return rule
            ? [{ ...rule, priority: (idx + 1) * FIREWALL_RULE_PRIORITY_STEP }]
            : []
        })
      })
      return previous
    },
    commit(orderedIds, previous) {
      onReorder(orderedIds)
        .catch((error: unknown) => {
          restore(previous)
          setReorderError(
            `Couldn't reorder the rules: ${error instanceof Error ? error.message : String(error)}`,
          )
        })
        .finally(() => void refresh())
    },
  })

  return (
    <FirewallRuleEditor
      dndId={dndId}
      emptyDescription={emptyDescription}
      error={reorderError}
      footerClassName={footerClassName}
      onCreate={async (fields) => {
        await onCreate(fields)
        await refresh()
      }}
      onDelete={async (id) => {
        await onDelete(id)
        await refresh()
      }}
      onReorder={reorder}
      onUpdate={update}
      readOnly={readOnly}
      rules={rules}
    />
  )
}
