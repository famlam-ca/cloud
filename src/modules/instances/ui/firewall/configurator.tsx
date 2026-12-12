"use client"

import * as React from "react"

import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import { api } from "@/lib/api/client"
import { useDebouncedReorder } from "@/modules/instances/hooks/use-debounced-reorder"
import type { InstanceFirewallRule } from "@/modules/instances/schemas/firewall-rule"

import { DEFAULT_NEW_FIREWALL_RULE, FirewallRuleEditor } from "./rule-editor"
import {
  FirewallSyncStatusBadge,
  pendingSyncRefetchInterval,
} from "./sync-status-badge"

function InstanceFirewallSyncStatus({
  canWrite,
  instanceId,
}: {
  canWrite: boolean
  instanceId: string
}) {
  const utils = api.useUtils()

  const { data } = api.instance.firewallStatus.useQuery(
    { instanceId },
    {
      refetchInterval: (query) =>
        pendingSyncRefetchInterval(query.state.data?.firewallSyncStatus),
    },
  )

  const retry = api.firewallRule.retrySync.useMutation({
    onSuccess() {
      void utils.instance.firewallStatus.invalidate({ instanceId })
    },
  })

  if (!data) return null

  return (
    <FirewallSyncStatusBadge
      onRetry={canWrite ? () => retry.mutate({ instanceId }) : undefined}
      retrying={retry.isPending}
      status={data.firewallSyncStatus}
    />
  )
}

export function InstanceFirewallConfigurator({
  instanceId,
}: {
  instanceId: string
}) {
  const utils = api.useUtils()

  const [rules] = api.firewallRule.list.useSuspenseQuery({ instanceId })
  const [access] = api.access.forInstance.useSuspenseQuery({ instanceId })
  const canWrite = access.permissions.includes("firewall:write")

  // The last failed change, shown above the rules and cleared on the next try.
  const [error, setError] = React.useState<string | null>(null)

  function fail(what: string, err: { message: string }) {
    console.error(`Failed to ${what} firewall rule:`, err)
    setError(`Couldn't ${what} the rule: ${err.message}`)
  }

  function settle() {
    void utils.firewallRule.list.invalidate({ instanceId })
    void utils.instance.firewallStatus.invalidate({ instanceId })
  }

  function rollback(prevData: InstanceFirewallRule[] | undefined) {
    if (prevData) utils.firewallRule.list.setData({ instanceId }, prevData)
  }

  const update = api.firewallRule.update.useMutation({
    // oxlint-disable perfectionist/sort-objects -- onMutate must appear before onError for TContext inference
    async onMutate(patch) {
      setError(null)
      void utils.firewallRule.list.cancel({ instanceId })
      const prevData = utils.firewallRule.list.getData({ instanceId })

      utils.firewallRule.list.setData({ instanceId }, (old) =>
        old?.map((rule) =>
          rule.id === patch.id ? { ...rule, ...patch } : rule,
        ),
      )

      return { prevData }
    },
    onError(error, _patch, ctx) {
      rollback(ctx?.prevData)
      fail("update", error)
    },
    onSettled: settle,
  })
  const remove = api.firewallRule.delete.useMutation({
    async onMutate({ id }) {
      setError(null)
      void utils.firewallRule.list.cancel({ instanceId })
      const prevData = utils.firewallRule.list.getData({ instanceId })

      utils.firewallRule.list.setData({ instanceId }, (old) =>
        old?.filter((rule) => rule.id !== id),
      )

      return { prevData }
    },
    onError(error, _input, ctx) {
      rollback(ctx?.prevData)
      fail("remove", error)
    },
    onSettled: settle,
  })
  const create = api.firewallRule.create.useMutation({
    async onMutate(input) {
      setError(null)
      void utils.firewallRule.list.cancel({ instanceId })
      const prevData = utils.firewallRule.list.getData({ instanceId })

      const optimisticRule: InstanceFirewallRule = {
        action: input.action,
        comment: input.comment ?? null,
        enabled: input.enabled ?? true,
        id: `optimistic-${crypto.randomUUID()}`,
        instanceId,
        portRange: input.portRange ?? null,
        priority:
          input.priority ??
          (prevData?.[prevData.length - 1]?.priority ?? 0) +
            FIREWALL_RULE_PRIORITY_STEP,
        protocol: input.protocol,
        sourceCidr: input.sourceCidr ?? null,
        sourceType: input.sourceType,
      }

      utils.firewallRule.list.setData({ instanceId }, (old) => [
        ...(old ?? []),
        optimisticRule,
      ])

      return { prevData }
    },
    onError(error, _input, ctx) {
      rollback(ctx?.prevData)
      fail("create", error)
    },
    onSettled: settle,
    // oxlint-enable perfectionist/sort-objects
  })
  const reorder = api.firewallRule.reorder.useMutation({
    onError(error) {
      fail("reorder", error)
    },
    onSettled: settle,
  })

  const debouncedReorder = useDebouncedReorder({
    apply(orderedIds) {
      setError(null)
      void utils.firewallRule.list.cancel({ instanceId })
      const prevData = utils.firewallRule.list.getData({ instanceId })

      utils.firewallRule.list.setData({ instanceId }, (old) => {
        if (!old) return old
        const byId = new Map(old.map((rule) => [rule.id, rule]))
        return orderedIds
          .map((id, idx) => {
            const rule = byId.get(id)
            return rule
              ? { ...rule, priority: (idx + 1) * FIREWALL_RULE_PRIORITY_STEP }
              : null
          })
          .filter((rule): rule is InstanceFirewallRule => rule !== null)
      })

      return prevData
    },
    commit(orderedIds, prevData) {
      reorder.mutate(
        { instanceId, orderedRuleIds: orderedIds },
        { onError: () => rollback(prevData) },
      )
    },
  })

  return (
    <div className="space-y-4">
      <div className="mb-8 flex items-center">
        <InstanceFirewallSyncStatus
          canWrite={canWrite}
          instanceId={instanceId}
        />
      </div>

      <FirewallRuleEditor
        dndId={`instance-firewall-${instanceId}`}
        error={error}
        onCreate={() =>
          // No priority: the server appends after the last rule.
          create.mutate({ ...DEFAULT_NEW_FIREWALL_RULE, instanceId })
        }
        onDelete={(id) => remove.mutate({ id })}
        onReorder={debouncedReorder}
        onUpdate={(id, patch) => update.mutate({ id, ...patch })}
        readOnly={!canWrite}
        rules={rules}
      />
    </div>
  )
}
