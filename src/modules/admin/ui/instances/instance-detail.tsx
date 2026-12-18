"use client"

import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"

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

import { formatMemory, timeAgo } from "../../helpers/format"
import { useInstanceJobs } from "../../hooks/use-instance-jobs"
import { ActivityFeed } from "../shared/activity-feed"
import { DetailList } from "../shared/detail-list"
import { InstanceStatus } from "../shared/status"
import { InstanceActionsMenu } from "./instance-actions"
import { InstanceJobAlerts, InstanceJobsError } from "./instance-jobs"

export function AdminInstanceDetail({ id }: { id: string }) {
  const [instance] = api.admin.instance.get.useSuspenseQuery(
    { id },
    {
      refetchInterval: (query) =>
        [
          "queued",
          "provisioning",
          "starting",
          "stopping",
          "restarting",
          "deleting",
        ].includes(query.state.data?.status ?? "")
          ? 5000
          : false,
    },
  )

  const jobs = useInstanceJobs(id)

  const firewallTone =
    instance.firewallSyncStatus === "failed"
      ? "destructive"
      : instance.firewallSyncStatus === "pending"
        ? "warning"
        : "success"

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeader
        actions={
          <>
            <InstanceStatus status={instance.status} />
            <InstanceActionsMenu instance={instance} trigger="button" />
          </>
        }
        description={`${instance.organization.name} · VM ${instance.pveVmid} on ${instance.pveNode}`}
        title={instance.hostname}
      />

      {jobs.data ? (
        <InstanceJobAlerts hostname={instance.hostname} jobs={jobs.data} />
      ) : jobs.error ? (
        <InstanceJobsError
          message={jobs.error.message}
          onRetry={() => void jobs.refetch()}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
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
                      href={`/admin/orgs/${instance.organization.id}` as Route}
                    >
                      {instance.organization.name}
                    </Link>
                  ),
                },
                {
                  label: "Member view",
                  value: (
                    <Link
                      className="text-primary hover:underline"
                      href={
                        organizationPath(
                          instance.organization.slug,
                          `instances/${instance.id}`,
                        ) as Route
                      }
                    >
                      Open in dashboard
                    </Link>
                  ),
                },
                {
                  label: "Template",
                  value: instance.operatingSystem?.name ?? "—",
                },
                {
                  label: "Created",
                  value: formatDate(instance.createdAt, "PPp"),
                },
                {
                  label: "Deleted",
                  value: instance.deletedAt
                    ? formatDate(instance.deletedAt, "PPp")
                    : "—",
                },
                {
                  label: "ID",
                  value: (
                    <span className="font-mono text-xs">{instance.id}</span>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resources</CardTitle>
            <CardDescription>
              {instance.plan?.name ?? "No plan"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: "vCPU", value: instance.cores },
                { label: "Memory", value: formatMemory(instance.memory) },
                { label: "Disk", value: `${instance.disk} GB` },
                { label: "Network", value: instance.network?.name ?? "—" },
                {
                  label: "Internet",
                  value: instance.internetAccess ? "Allowed" : "Blocked",
                },
                {
                  label: "Addresses",
                  value:
                    instance.ipAllocations.length === 0 ? (
                      "—"
                    ) : (
                      <ul className="space-y-1">
                        {instance.ipAllocations.map((a) => (
                          <li className="font-mono text-xs" key={a.id}>
                            {a.ipAddress}
                            {a.isPrimary ? " (primary)" : ""}
                            {a.macAddress ? ` · ${a.macAddress}` : ""}
                          </li>
                        ))}
                      </ul>
                    ),
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Protection</CardTitle>
            <CardDescription>Firewall, backups and SSH keys</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                {
                  label: "Firewall",
                  value: (
                    <div className="space-y-1">
                      <Badge variant={firewallTone}>
                        {instance.firewallSyncStatus}
                      </Badge>
                      <p className="text-xs text-muted-foreground">
                        {plural(instance.firewallRuleCount, "custom rule")} ·{" "}
                        {plural(instance.securityGroupCount, "security group")}{" "}
                        · synced {timeAgo(instance.firewallSyncedAt)}
                      </p>
                      {instance.firewallSyncError ? (
                        <p className="text-xs text-destructive">
                          {instance.firewallSyncError}
                        </p>
                      ) : null}
                      <Link
                        className="text-xs text-primary hover:underline"
                        href={`/admin/firewalls/${instance.id}` as Route}
                      >
                        View effective rules
                      </Link>
                    </div>
                  ),
                },
                {
                  label: "Backups",
                  value: instance.backupEnabled ? (
                    <div className="space-y-1">
                      <Badge
                        variant={
                          instance.backupLastStatus === "failed"
                            ? "destructive"
                            : "success"
                        }
                      >
                        {instance.backupLastStatus ?? "scheduled"}
                      </Badge>
                      <p className="text-xs text-muted-foreground">
                        Last run {timeAgo(instance.backupLastRunAt)}
                      </p>
                      {instance.backupLastError ? (
                        <p className="text-xs text-destructive">
                          {instance.backupLastError}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    "Off"
                  ),
                },
                {
                  label: "SSH keys",
                  value:
                    instance.sshKeys.length === 0 ? (
                      "—"
                    ) : (
                      <ul className="space-y-1">
                        {instance.sshKeys.map((key) => (
                          <li key={key.id}>
                            {key.name}
                            <p className="truncate font-mono text-[0.65rem] text-muted-foreground">
                              {key.fingerprint}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ),
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>
            Everything logged against this instance
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ActivityFeed
            filters={{ referenceId: instance.id, referenceType: "instance" }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
