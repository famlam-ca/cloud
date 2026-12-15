"use client"

import { IconAlertTriangle } from "@tabler/icons-react"
import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { AdminPageHeader } from "@/modules/admin/layout/page-header"
import { FirewallSyncStatusBadge } from "@/modules/instances/ui/firewall/sync-status-badge"

import { timeAgo } from "../../helpers/format"
import { useInvalidateFirewalls } from "../../hooks/use-invalidate-firewalls"
import { ActivityFeed } from "../shared/activity-feed"
import { DetailList } from "../shared/detail-list"
import { InstanceStatus } from "../shared/status"
import { DeleteSecurityGroupButton } from "./delete-security-group-button"
import { AdminRuleEditor } from "./rule-editor"
import { SyncNowButton, syncRefetchInterval } from "./sync-status"

export function AdminSecurityGroupDetail({ id }: { id: string }) {
  const invalidate = useInvalidateFirewalls()
  const [group] = api.admin.securityGroup.get.useSuspenseQuery(
    { id },
    {
      refetchInterval: (query) =>
        syncRefetchInterval(
          query.state.data ? [query.state.data.syncStatus] : undefined,
          false,
        ),
    },
  )

  const sync = api.admin.securityGroup.retrySync.useMutation({
    onSuccess: invalidate,
  })

  const utils = api.useUtils()
  const createRule = api.admin.securityGroup.createRule.useMutation()
  const updateRule = api.admin.securityGroup.updateRule.useMutation()
  const deleteRule = api.admin.securityGroup.deleteRule.useMutation()
  const reorderRules = api.admin.securityGroup.reorderRules.useMutation()

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeader
        actions={
          <>
            <FirewallSyncStatusBadge status={group.syncStatus} />
            <SyncNowButton
              onClick={() => sync.mutate({ id: group.id })}
              pending={sync.isPending}
              status={group.syncStatus}
            />
            <DeleteSecurityGroupButton
              attachedCount={group.instances.length}
              id={group.id}
              name={group.name}
              organizationName={group.organization.name}
            />
          </>
        }
        description={`Security group of ${group.organization.name}`}
        title={group.name}
      />

      {sync.error ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>Couldn&apos;t queue the sync</AlertTitle>
          <AlertDescription>{sync.error.message}</AlertDescription>
        </Alert>
      ) : null}

      {group.syncStatus === "failed" ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>The last sync failed</AlertTitle>
          <AlertDescription>
            Proxmox may not have these rules, so instances using this group may
            not get them.
            {group.syncError ? (
              <span className="mt-1 block font-mono text-xs">
                {group.syncError}
              </span>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>Rules</CardTitle>
            <CardDescription>
              Inbound, checked top to bottom after each instance&apos;s own
              rules. The first match decides.{" "}
              {group.instances.length > 0
                ? `Edits reach all ${plural(group.instances.length, "attached instance")} within seconds`
                : "Edits reach Proxmox within seconds"}{" "}
              and show in {group.organization.name}&apos;s activity log under
              your name.
            </CardDescription>
          </CardHeader>
          <AdminRuleEditor
            cache={{
              cancel: () => utils.admin.securityGroup.get.cancel({ id }),
              get: () => utils.admin.securityGroup.get.getData({ id })?.rules,
              set: (update) =>
                utils.admin.securityGroup.get.setData({ id }, (old) =>
                  old ? { ...old, rules: update(old.rules) } : old,
                ),
            }}
            dndId={`admin-security-group-${group.id}`}
            emptyDescription="No rules yet: the group doesn't allow or block anything."
            onCreate={(fields) =>
              createRule.mutateAsync({ ...fields, securityGroupId: group.id })
            }
            onDelete={(ruleId) => deleteRule.mutateAsync({ id: ruleId })}
            onReorder={(orderedRuleIds) =>
              reorderRules.mutateAsync({
                orderedRuleIds,
                securityGroupId: group.id,
              })
            }
            onUpdate={(ruleId, patch) =>
              updateRule.mutateAsync({ id: ruleId, ...patch })
            }
            refresh={invalidate}
            rules={group.rules}
          />
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  {
                    label: "Organization",
                    value: (
                      <Link
                        className="hover:underline"
                        href={`/admin/orgs/${group.organization.id}` as Route}
                      >
                        {group.organization.name}
                      </Link>
                    ),
                  },
                  {
                    label: "Member view",
                    value: (
                      <Link
                        className="text-primary hover:underline"
                        href={organizationPath(
                          group.organization.slug,
                          `security-groups/${group.id}`,
                        )}
                      >
                        Open in dashboard
                      </Link>
                    ),
                  },
                  {
                    label: "Description",
                    value: group.description || (
                      <span className="text-muted-foreground">None</span>
                    ),
                  },
                  {
                    label: "Proxmox group",
                    value: (
                      <span className="font-mono text-xs">{group.pveName}</span>
                    ),
                  },
                  {
                    label: "Last synced",
                    value: group.syncedAt ? timeAgo(group.syncedAt) : "Never",
                  },
                  {
                    label: "Created",
                    value: formatDate(group.createdAt, "PPp"),
                  },
                  {
                    label: "ID",
                    value: (
                      <span className="font-mono text-xs">{group.id}</span>
                    ),
                  },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Attached instances</CardTitle>
              <CardDescription>
                {group.instances.length === 0
                  ? "Not attached to any live instance"
                  : `${plural(group.instances.length, "live instance")} use these rules`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {group.instances.length === 0 ? (
                <Empty className="border border-dashed bg-muted/40 py-8">
                  <EmptyHeader>
                    <EmptyTitle>Not attached</EmptyTitle>
                    <EmptyDescription>
                      These rules don&apos;t apply to any instance yet.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="-mx-2 flex flex-col divide-y">
                  {group.instances.map((instance) => (
                    <Link
                      className="flex items-center justify-between gap-3 px-2 py-2 hover:bg-muted/50"
                      href={`/admin/firewalls/${instance.id}` as Route}
                      key={instance.id}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm">{instance.hostname}</p>
                        <p className="text-xs text-muted-foreground">
                          Attached {timeAgo(instance.attachedAt)}
                        </p>
                      </div>
                      <InstanceStatus status={instance.status} />
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>
            Everything logged against this security group
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ActivityFeed
            filters={{ referenceId: group.id, referenceType: "security_group" }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
