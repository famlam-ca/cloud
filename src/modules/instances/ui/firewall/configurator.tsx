"use client"

import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react"
import * as React from "react"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { FIREWALL_RULE_PRIORITY_STEP } from "@/constants/app"
import { api } from "@/lib/api/client"
import { useDebouncedReorder } from "@/modules/instances/hooks/use-debounced-reorder"
import type { InstanceFirewallRule } from "@/modules/instances/schemas/firewall-rule"

import { FirewallRuleEditor } from "./rule-editor"
import {
  FirewallSyncStatusBadge,
  pendingSyncRefetchInterval,
} from "./sync-status-badge"

/** Shown in the card when the last sync to Proxmox failed, with a retry. */
function FirewallSyncFailed({
  canRetry,
  instanceId,
  syncError,
}: {
  canRetry: boolean
  instanceId: string
  syncError: string | null
}) {
  const utils = api.useUtils()
  const retry = api.firewallRule.retrySync.useMutation({
    onSettled() {
      void utils.instance.firewallStatus.invalidate({ instanceId })
    },
  })

  return (
    <div className="px-(--card-spacing)">
      <Alert variant="destructive">
        <IconAlertTriangle />
        <AlertTitle>The rules could not be applied</AlertTitle>
        <AlertDescription>
          {retry.error
            ? `Couldn't retry: ${retry.error.message}`
            : (syncError ??
              "The firewall did not accept the last change. The rules shown here may not be in effect yet.")}
        </AlertDescription>
        {canRetry && (
          <AlertAction>
            <Button
              disabled={retry.isPending}
              onClick={() => retry.mutate({ instanceId })}
              size="xs"
              variant="outline"
            >
              {retry.isPending ? <Spinner /> : <IconRefresh />}
              {retry.isPending ? "Retrying…" : "Retry"}
            </Button>
          </AlertAction>
        )}
      </Alert>
    </div>
  )
}

export function InstanceFirewallConfigurator({
  instanceId,
}: {
  instanceId: string
}) {
  const utils = api.useUtils()
  const key = { instanceId }

  const [rules] = api.firewallRule.list.useSuspenseQuery(key)
  const [access] = api.access.forInstance.useSuspenseQuery(key)
  const [status] = api.instance.firewallStatus.useSuspenseQuery(key, {
    refetchInterval: (query) =>
      pendingSyncRefetchInterval(query.state.data?.firewallSyncStatus),
  })
  const canWrite = access.permissions.includes("firewall:write")

  // The last failed reorder, shown above the rules and cleared on the next try.
  const [reorderError, setReorderError] = React.useState<string | null>(null)

  // Returned from the mutation callbacks so `mutateAsync` resolves only once
  // the list shows the change: the dialogs close onto the updated rules.
  function refresh() {
    return Promise.all([
      utils.firewallRule.list.invalidate(key),
      utils.instance.firewallStatus.invalidate(key),
    ])
  }

  function rollback(prevData: InstanceFirewallRule[] | undefined) {
    if (prevData) utils.firewallRule.list.setData(key, prevData)
  }

  const create = api.firewallRule.create.useMutation({ onSuccess: refresh })
  const remove = api.firewallRule.delete.useMutation({ onSuccess: refresh })
  const update = api.firewallRule.update.useMutation({
    // oxlint-disable perfectionist/sort-objects -- onMutate must appear before onError for TContext inference
    async onMutate(patch) {
      await utils.firewallRule.list.cancel(key)
      const prevData = utils.firewallRule.list.getData(key)
      utils.firewallRule.list.setData(key, (old) =>
        old?.map((rule) =>
          rule.id === patch.id ? { ...rule, ...patch } : rule,
        ),
      )
      return { prevData }
    },
    onError(_error, _patch, ctx) {
      rollback(ctx?.prevData)
    },
    onSettled: refresh,
    // oxlint-enable perfectionist/sort-objects
  })
  const reorder = api.firewallRule.reorder.useMutation({
    onError(error) {
      setReorderError(`Couldn't reorder the rules: ${error.message}`)
    },
    onSettled: refresh,
  })

  const debouncedReorder = useDebouncedReorder({
    apply(orderedIds) {
      setReorderError(null)
      void utils.firewallRule.list.cancel(key)
      const prevData = utils.firewallRule.list.getData(key)

      utils.firewallRule.list.setData(key, (old) => {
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
    <Card size="sm">
      <CardHeader>
        <CardTitle>Rules</CardTitle>
        <CardDescription>
          Checked top to bottom; the first rule that matches decides. Platform
          operators keep SSH access whatever the rules say.
        </CardDescription>
        <CardAction>
          <FirewallSyncStatusBadge status={status.firewallSyncStatus} />
        </CardAction>
      </CardHeader>

      {status.firewallSyncStatus === "failed" && (
        <FirewallSyncFailed
          canRetry={canWrite}
          instanceId={instanceId}
          syncError={status.firewallSyncError}
        />
      )}

      <FirewallRuleEditor
        dndId={`instance-firewall-${instanceId}`}
        emptyDescription="Without rules of its own, this instance only lets in what its security groups allow and traffic from your organization's other instances."
        error={reorderError}
        // No priority: the server appends after the last rule.
        onCreate={(fields) => create.mutateAsync({ ...fields, instanceId })}
        onDelete={(id) => remove.mutateAsync({ id })}
        onReorder={debouncedReorder}
        onUpdate={(id, patch) => update.mutateAsync({ id, ...patch })}
        readOnly={!canWrite}
        rules={rules}
      />
    </Card>
  )
}
