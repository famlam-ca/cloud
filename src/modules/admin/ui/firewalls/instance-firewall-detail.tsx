"use client"

import { IconAlertTriangle, IconInfoCircle } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"
import type * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { AdminPageHeader } from "@/modules/admin/layout/page-header"
import { FirewallSyncStatusBadge } from "@/modules/instances/ui/firewall/sync-status-badge"

import { timeAgo } from "../../helpers/format"
import { useInvalidateFirewalls } from "../../hooks/use-invalidate-firewalls"
import { DetailList } from "../shared/detail-list"
import { InstanceStatus } from "../shared/status"
import { AdminRuleEditor } from "./rule-editor"
import { AdminRuleList, DefaultPolicyList, PlatformRuleList } from "./rule-list"
import { SyncNowButton, syncRefetchInterval } from "./sync-status"

function Stage({
  aside,
  children,
  description,
  step,
  title,
}: {
  aside?: React.ReactNode
  children: React.ReactNode
  description: React.ReactNode
  step: number
  title: string
}) {
  return (
    <section aria-label={title} className="border-t">
      <header className="flex items-start gap-3 bg-muted/40 px-(--card-spacing) py-2.5">
        <span
          aria-hidden
          className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-xs font-medium tabular-nums ring-1 ring-border"
        >
          {step}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {aside}
      </header>
      {children}
    </section>
  )
}

export function AdminInstanceFirewall({ id }: { id: string }) {
  const invalidate = useInvalidateFirewalls()
  const [firewall] = api.admin.firewall.get.useSuspenseQuery(
    { id },
    {
      refetchInterval: (query) => {
        const data = query.state.data
        return syncRefetchInterval(
          data
            ? [
                data.instance.firewallSyncStatus,
                ...data.securityGroups.map((g) => g.syncStatus),
              ]
            : undefined,
          false,
        )
      },
    },
  )

  const sync = api.admin.instance.retryFirewallSync.useMutation({
    onSuccess: invalidate,
  })

  const utils = api.useUtils()
  const createRule = api.admin.firewall.createRule.useMutation()
  const updateRule = api.admin.firewall.updateRule.useMutation()
  const deleteRule = api.admin.firewall.deleteRule.useMutation()
  const reorderRules = api.admin.firewall.reorderRules.useMutation()

  const {
    instance,
    operatorRules,
    platformRules,
    policy,
    rules,
    securityGroups,
  } = firewall
  const deleted = !!instance.deletedAt
  const groupRuleCount = securityGroups.reduce(
    (n, group) => n + group.rules.length,
    0,
  )

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeader
        actions={
          deleted ? null : (
            <>
              <FirewallSyncStatusBadge status={instance.firewallSyncStatus} />
              <SyncNowButton
                onClick={() => sync.mutate({ id: instance.id })}
                pending={sync.isPending}
                status={instance.firewallSyncStatus}
              />
            </>
          )
        }
        description={`Firewall of ${instance.organization.name}'s instance · VM ${instance.pveVmid} on ${instance.pveNode}`}
        title={instance.hostname}
      />

      {deleted ? (
        <Alert variant="warning">
          <IconInfoCircle />
          <AlertTitle>This instance was deleted</AlertTitle>
          <AlertDescription>
            Its firewall went with the VM. The rules below are what it had.
          </AlertDescription>
        </Alert>
      ) : null}

      {sync.error ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>Couldn&apos;t queue the sync</AlertTitle>
          <AlertDescription>{sync.error.message}</AlertDescription>
        </Alert>
      ) : null}

      {!deleted && instance.firewallSyncStatus === "failed" ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>The last sync failed</AlertTitle>
          <AlertDescription>
            Proxmox may be enforcing something other than what is shown below.
            {instance.firewallSyncError ? (
              <span className="mt-1 block font-mono text-xs">
                {instance.firewallSyncError}
              </span>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="gap-4 pb-0">
          <CardHeader>
            <CardTitle>Effective rules</CardTitle>
            <CardDescription>
              Proxmox checks these top to bottom and stops at the first rule
              that matches. Instance and security group rules filter inbound
              traffic. Your edits reach Proxmox within seconds and show in{" "}
              {instance.organization.name}&apos;s activity log under your name.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Stage
              description="Added to every instance, before anything its organization can change"
              step={1}
              title="Operator access"
            >
              <PlatformRuleList label="Operator access" rules={operatorRules} />
            </Stage>

            <Stage
              description={
                rules.length === 0
                  ? "Set on this instance by its organization"
                  : `${plural(rules.length, "rule")} set on this instance by its organization`
              }
              step={2}
              title="Instance rules"
            >
              <AdminRuleEditor
                cache={{
                  cancel: () => utils.admin.firewall.get.cancel({ id }),
                  get: () => utils.admin.firewall.get.getData({ id })?.rules,
                  set: (update) =>
                    utils.admin.firewall.get.setData({ id }, (old) =>
                      old ? { ...old, rules: update(old.rules) } : old,
                    ),
                }}
                dndId={`admin-instance-firewall-${instance.id}`}
                emptyDescription="No rules of its own: it lets in what its security groups and the platform rules below allow."
                footerClassName="rounded-none"
                onCreate={(fields) =>
                  createRule.mutateAsync({ ...fields, instanceId: instance.id })
                }
                onDelete={(ruleId) => deleteRule.mutateAsync({ id: ruleId })}
                onReorder={(orderedRuleIds) =>
                  reorderRules.mutateAsync({
                    instanceId: instance.id,
                    orderedRuleIds,
                  })
                }
                onUpdate={(ruleId, patch) =>
                  updateRule.mutateAsync({ id: ruleId, ...patch })
                }
                readOnly={deleted}
                refresh={invalidate}
                rules={rules}
              />
            </Stage>

            <Stage
              description={
                securityGroups.length === 0
                  ? "Shared rule sets, in the order they were attached"
                  : `${plural(securityGroups.length, "group")} with ${plural(groupRuleCount, "rule")}, in the order they were attached`
              }
              step={3}
              title="Security groups"
            >
              {securityGroups.length === 0 ? (
                <p className="px-(--card-spacing) py-3 text-sm text-muted-foreground">
                  None attached.
                </p>
              ) : (
                securityGroups.map((group) => (
                  <div className="border-t first:border-t-0" key={group.id}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-(--card-spacing) pt-3 pb-1">
                      <Link
                        className="text-sm font-medium hover:underline"
                        href={
                          `/admin/firewalls/security-groups/${group.id}` as Route
                        }
                      >
                        {group.name}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {plural(group.rules.length, "rule")} · attached{" "}
                        {timeAgo(group.attachedAt)} ·{" "}
                        <Link
                          className="text-primary hover:underline"
                          href={
                            `/admin/firewalls/security-groups/${group.id}` as Route
                          }
                        >
                          Edit group rules
                        </Link>
                      </span>
                      {group.syncStatus === "synced" ? null : (
                        <span className="ml-auto">
                          <FirewallSyncStatusBadge status={group.syncStatus} />
                        </span>
                      )}
                    </div>
                    <AdminRuleList
                      empty="No rules in this group."
                      label={`Rules of ${group.name}`}
                      rules={group.rules}
                    />
                  </div>
                ))
              )}
            </Stage>

            <Stage
              description="Added to every instance: the organization's own network, and isolation from other tenants"
              step={4}
              title="Platform rules"
            >
              <PlatformRuleList label="Platform rules" rules={platformRules} />
            </Stage>

            <Stage
              description="Applies when nothing above matched"
              step={5}
              title="Default policy"
            >
              <DefaultPolicyList policy={policy} />
            </Stage>
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                {
                  label: "Instance",
                  value: (
                    <Link
                      className="hover:underline"
                      href={`/admin/instances/${instance.id}` as Route}
                    >
                      {instance.hostname}
                    </Link>
                  ),
                },
                {
                  label: "Organization",
                  value: (
                    <Link
                      className="hover:underline"
                      href={`/admin/orgs/${instance.organization.id}` as Route}
                    >
                      {instance.organization.name}
                    </Link>
                  ),
                },
                {
                  label: "Member view",
                  value: deleted ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <Link
                      className="text-primary hover:underline"
                      href={organizationPath(
                        instance.organization.slug,
                        `instances/${instance.id}/firewall`,
                      )}
                    >
                      Open in dashboard
                    </Link>
                  ),
                },
                {
                  label: "Status",
                  value: <InstanceStatus status={instance.status} />,
                },
                {
                  label: "Address",
                  value: (
                    <span className="font-mono text-xs">
                      {instance.ipAddress ?? "—"}
                    </span>
                  ),
                },
                {
                  label: "Internet",
                  value: instance.internetAccess ? (
                    "Allowed"
                  ) : (
                    <div className="space-y-1">
                      <Badge variant="secondary">Blocked</Badge>
                      <p className="text-xs text-muted-foreground">
                        Outbound only reaches the organization&apos;s own
                        instances.
                      </p>
                    </div>
                  ),
                },
                {
                  label: "Last synced",
                  value: instance.firewallSyncedAt
                    ? timeAgo(instance.firewallSyncedAt)
                    : "When it was provisioned",
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
