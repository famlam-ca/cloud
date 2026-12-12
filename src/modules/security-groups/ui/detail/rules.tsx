"use client"

import * as React from "react"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import { api } from "@/lib/api/client"
import { useDebouncedReorder } from "@/modules/instances/hooks/use-debounced-reorder"
import { FirewallRuleEditor } from "@/modules/instances/ui/firewall/rule-editor"
import type { SecurityGroupRule } from "@/modules/security-groups/schemas/security-group"

export function SecurityGroupRules({
  canEdit,
  securityGroupId,
}: {
  canEdit: boolean
  securityGroupId: string
}) {
  const utils = api.useUtils()
  const key = { securityGroupId }

  const [rules] = api.securityGroupRule.list.useSuspenseQuery(key)

  const [reorderError, setReorderError] = React.useState<string | null>(null)

  function refresh() {
    return Promise.all([
      utils.securityGroupRule.list.invalidate(key),
      utils.securityGroup.get.invalidate({ id: securityGroupId }),
      utils.securityGroup.list.invalidate(),
    ])
  }

  function snapshot() {
    void utils.securityGroupRule.list.cancel(key)
    return utils.securityGroupRule.list.getData(key)
  }

  function rollback(prevData: SecurityGroupRule[] | undefined) {
    if (prevData) utils.securityGroupRule.list.setData(key, prevData)
  }

  const create = api.securityGroupRule.create.useMutation({
    onSuccess: refresh,
  })
  const remove = api.securityGroupRule.delete.useMutation({
    onSuccess: refresh,
  })
  const update = api.securityGroupRule.update.useMutation({
    // oxlint-disable perfectionist/sort-objects -- onMutate must appear before onError for TContext inference
    onMutate(patch) {
      const prevData = snapshot()
      utils.securityGroupRule.list.setData(key, (old) =>
        old?.map((rule) =>
          rule.id === patch.id ? { ...rule, ...patch } : rule,
        ),
      )
      return { prevData }
    },
    onError(_err, _patch, ctx) {
      rollback(ctx?.prevData)
    },
    onSettled: refresh,
    // oxlint-enable perfectionist/sort-objects
  })
  const reorder = api.securityGroupRule.reorder.useMutation({
    onError(err) {
      setReorderError(`Couldn't reorder the rules: ${err.message}`)
    },
    onSettled: refresh,
  })

  const debouncedReorder = useDebouncedReorder({
    apply(orderedIds) {
      setReorderError(null)
      const prevData = snapshot()
      utils.securityGroupRule.list.setData(key, (old) => {
        if (!old) return old
        const byId = new Map(old.map((rule) => [rule.id, rule]))
        return orderedIds
          .map((id, idx) => {
            const rule = byId.get(id)
            return rule
              ? { ...rule, priority: (idx + 1) * FIREWALL_RULE_PRIORITY_STEP }
              : null
          })
          .filter((rule): rule is SecurityGroupRule => rule !== null)
      })
      return prevData
    },
    commit(orderedIds, prevData) {
      reorder.mutate(
        { orderedRuleIds: orderedIds, securityGroupId },
        { onError: () => rollback(prevData) },
      )
    },
  })

  return (
    <FirewallRuleEditor
      dndId={`security-group-${securityGroupId}`}
      emptyDescription="Rules added here apply to every instance this group is attached to."
      error={reorderError}
      onCreate={(fields) => create.mutateAsync({ ...fields, securityGroupId })}
      onDelete={(id) => remove.mutateAsync({ id })}
      onReorder={debouncedReorder}
      onUpdate={(id, patch) => update.mutateAsync({ id, ...patch })}
      readOnly={!canEdit}
      rules={rules}
    />
  )
}
