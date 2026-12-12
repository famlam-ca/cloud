"use client"

import * as React from "react"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import { api } from "@/lib/api/client"
import { useDebouncedReorder } from "@/modules/instances/hooks/use-debounced-reorder"
import {
  DEFAULT_NEW_FIREWALL_RULE,
  FirewallRuleEditor,
} from "@/modules/instances/ui/firewall/rule-editor"
import type { SecurityGroupRule } from "@/modules/security-groups/schemas/security-group"

/**
 * The group's rules in the shared firewall rule editor. Changes are applied
 * optimistically and synced to the Proxmox group once (debounced on the
 * server); attached instances pick them up from there.
 */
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

  // The last failed change, shown above the rules and cleared on the next try.
  const [error, setError] = React.useState<string | null>(null)

  function fail(what: string, err: { message: string }) {
    console.error(`Failed to ${what} security group rule:`, err)
    setError(`Couldn't ${what} the rule: ${err.message}`)
  }

  function settle() {
    void utils.securityGroupRule.list.invalidate(key)
    void utils.securityGroup.get.invalidate({ id: securityGroupId })
    void utils.securityGroup.list.invalidate()
  }

  function snapshot() {
    setError(null)
    void utils.securityGroupRule.list.cancel(key)
    return utils.securityGroupRule.list.getData(key)
  }

  function rollback(prevData: SecurityGroupRule[] | undefined) {
    if (prevData) utils.securityGroupRule.list.setData(key, prevData)
  }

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
    onError(err, _patch, ctx) {
      rollback(ctx?.prevData)
      fail("update", err)
    },
    onSettled: settle,
  })
  const remove = api.securityGroupRule.delete.useMutation({
    onMutate({ id }) {
      const prevData = snapshot()
      utils.securityGroupRule.list.setData(key, (old) =>
        old?.filter((rule) => rule.id !== id),
      )
      return { prevData }
    },
    onError(err, _input, ctx) {
      rollback(ctx?.prevData)
      fail("remove", err)
    },
    onSettled: settle,
  })
  const create = api.securityGroupRule.create.useMutation({
    onMutate(input) {
      const prevData = snapshot()
      const optimisticRule: SecurityGroupRule = {
        action: input.action,
        comment: input.comment ?? null,
        enabled: input.enabled ?? true,
        id: `optimistic-${crypto.randomUUID()}`,
        portRange: input.portRange ?? null,
        priority:
          (prevData?.[prevData.length - 1]?.priority ?? 0) +
          FIREWALL_RULE_PRIORITY_STEP,
        protocol: input.protocol,
        securityGroupId,
        sourceCidr: input.sourceCidr ?? null,
        sourceType: input.sourceType,
      }
      utils.securityGroupRule.list.setData(key, (old) => [
        ...(old ?? []),
        optimisticRule,
      ])
      return { prevData }
    },
    onError(err, _input, ctx) {
      rollback(ctx?.prevData)
      fail("add", err)
    },
    onSettled: settle,
    // oxlint-enable perfectionist/sort-objects
  })
  const reorder = api.securityGroupRule.reorder.useMutation({
    onError(err) {
      fail("reorder", err)
    },
    onSettled: settle,
  })

  const debouncedReorder = useDebouncedReorder({
    apply(orderedIds) {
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
      error={error}
      onCreate={() =>
        create.mutate({ ...DEFAULT_NEW_FIREWALL_RULE, securityGroupId })
      }
      onDelete={(id) => remove.mutate({ id })}
      onReorder={debouncedReorder}
      onUpdate={(id, patch) => update.mutate({ id, ...patch })}
      readOnly={!canEdit}
      rules={rules}
    />
  )
}
