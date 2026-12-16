"use client"

import {
  IconAlertTriangle,
  IconCpu,
  IconDatabaseExport,
  IconServer2,
  IconTrash,
  IconUsers,
  IconUsersGroup,
  IconWall,
} from "@tabler/icons-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

import {
  formatBytes,
  formatDuration,
  formatMemory,
  percent,
} from "../../helpers/format"
import { StarterSetup } from "../setup/starter-setup"
import { ActivityRow } from "../shared/activity-row"
import { StatCard, UsageBar } from "../shared/stat-card"
import { HealthDot, InstanceStatus } from "../shared/status"

const SERVICE_LABELS = {
  database: "PostgreSQL",
  opnsense: "OPNsense",
  proxmox: "Proxmox",
  redis: "Redis",
} as const

export function ServiceHealth() {
  const { data, isPending } = api.admin.infra.health.useQuery(undefined, {
    refetchInterval: 30_000,
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Services</CardTitle>
        <CardDescription>What the platform talks to</CardDescription>
        <CardAction>
          <Button
            nativeButton={false}
            render={<Link href="/admin/infra" />}
            size="sm"
            variant="link"
          >
            Infrastructure
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {(Object.keys(SERVICE_LABELS) as (keyof typeof SERVICE_LABELS)[]).map(
          (key) => {
            const check = data?.[key]

            return (
              <div className="flex items-center gap-3 py-2.5" key={key}>
                {isPending ? (
                  <Skeleton className="size-2 rounded-full" />
                ) : (
                  <HealthDot ok={!!check?.ok} />
                )}
                <span className="flex-1 text-sm">{SERVICE_LABELS[key]}</span>
                <span
                  className="max-w-48 truncate text-xs text-muted-foreground"
                  title={check?.detail ?? undefined}
                >
                  {check ? (check.ok ? check.detail : "Unreachable") : null}
                </span>
                <span className="w-14 text-right text-xs text-muted-foreground tabular-nums">
                  {check ? `${check.latencyMs} ms` : null}
                </span>
              </div>
            )
          },
        )}
      </CardContent>
    </Card>
  )
}

function Capacity({
  allocated,
}: {
  allocated: { cores: number; disk: number; memory: number }
}) {
  const {
    data: node,
    error,
    isPending,
  } = api.admin.infra.node.useQuery(undefined, {
    refetchInterval: 60_000,
    retry: false,
  })

  const rows = node
    ? [
        {
          detail: `${allocated.cores} vCPU allocated on ${node.cpus} threads`,
          label: "CPU",
          value: percent(allocated.cores, node.cpus),
        },
        {
          detail: `${formatMemory(allocated.memory)} of ${formatBytes(node.memory.total)}`,
          label: "Memory",
          value: percent(allocated.memory * 1024 * 1024, node.memory.total),
        },
      ]
    : []

  return (
    <Card>
      <CardHeader>
        <CardTitle>Capacity</CardTitle>
        <CardDescription>
          {node
            ? `Node ${node.name} · up ${formatDuration(node.uptime)} · ${Math.round(node.cpu * 100)}% CPU now`
            : "Allocated to live instances"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isPending ? (
          <Skeleton className="h-20" />
        ) : error ? (
          <p className="text-sm text-muted-foreground">
            Proxmox is unreachable: {allocated.cores} vCPU,{" "}
            {formatMemory(allocated.memory)} and {allocated.disk} GB allocated.
          </p>
        ) : (
          <>
            {rows.map((row) => (
              <div className="space-y-1.5" key={row.label}>
                <div className="flex items-baseline justify-between text-sm">
                  <span>{row.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {row.detail}
                  </span>
                </div>
                <UsageBar value={row.value} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              {allocated.disk} GB of disk allocated · overcommit above 100% is
              allowed by Proxmox
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export function AdminDashboard() {
  const [stats] = api.admin.overview.stats.useSuspenseQuery()
  const [counts] = api.admin.overview.counts.useSuspenseQuery()

  const totalInstances = stats.instancesByStatus.reduce(
    (n, s) => n + s.count,
    0,
  )
  const { attention } = stats
  const firewallFailures =
    attention.firewallFailures + attention.securityGroupFailures
  const needsAttention =
    attention.failedInstances + firewallFailures + attention.backupFailures

  return (
    <div className="flex flex-col gap-4">
      <StarterSetup />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          hint={`${stats.backups.enabled} with backups`}
          href="/admin/instances"
          icon={IconServer2}
          label="Live instances"
          value={counts.instances}
        />
        <StatCard
          hint={`${stats.tenancy.admins} admin${stats.tenancy.admins === 1 ? "" : "s"}${stats.tenancy.banned ? ` · ${stats.tenancy.banned} banned` : ""}`}
          href="/admin/users"
          icon={IconUsers}
          label="Users"
          value={stats.tenancy.users}
        />
        <StatCard
          href="/admin/orgs"
          icon={IconUsersGroup}
          label="Organizations"
          value={stats.tenancy.orgs}
        />
        <StatCard
          hint={`${formatMemory(stats.capacity.memory)} · ${stats.capacity.disk} GB`}
          icon={IconCpu}
          label="vCPUs allocated"
          value={stats.capacity.cores}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          href="/admin/instances"
          icon={IconAlertTriangle}
          label="Failed instances"
          tone={attention.failedInstances ? "danger" : "success"}
          value={attention.failedInstances}
        />
        <StatCard
          hint={
            firewallFailures
              ? `${plural(attention.firewallFailures, "instance")} · ${plural(attention.securityGroupFailures, "security group")}`
              : undefined
          }
          href={
            attention.firewallFailures === 0 &&
            attention.securityGroupFailures > 0
              ? "/admin/firewalls/security-groups"
              : "/admin/firewalls"
          }
          icon={IconWall}
          label="Firewall sync failures"
          tone={firewallFailures ? "danger" : "success"}
          value={firewallFailures}
        />
        <StatCard
          href="/admin/infra/queues"
          icon={IconDatabaseExport}
          label="Last backup failed"
          tone={attention.backupFailures ? "warning" : "success"}
          value={attention.backupFailures}
        />
        <StatCard
          href="/admin/infra/queues"
          icon={IconTrash}
          label="Pending deletion"
          tone={attention.pendingDeletion ? "warning" : "default"}
          value={attention.pendingDeletion}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Instances by status</CardTitle>
            <CardDescription>{totalInstances} active instances</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {stats.instancesByStatus.length === 0 ? (
              <p className="text-sm text-muted-foreground">No instances yet.</p>
            ) : (
              stats.instancesByStatus
                .toSorted((a, b) => b.count - a.count)
                .map((row) => (
                  <div className="space-y-1.5" key={row.status}>
                    <div className="flex items-center justify-between">
                      <InstanceStatus status={row.status} />
                      <span className="text-sm tabular-nums">{row.count}</span>
                    </div>
                    <UsageBar value={percent(row.count, totalInstances)} />
                  </div>
                ))
            )}
          </CardContent>
        </Card>
        <Capacity allocated={stats.capacity} />
        <ServiceHealth />
      </div>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Recent failures</CardTitle>
          <CardDescription>
            {needsAttention
              ? "Worker failures across every organization"
              : "Nothing is failing right now"}
          </CardDescription>
          <CardAction>
            <Button
              nativeButton={false}
              render={<Link href="/admin/activity" />}
              size="sm"
              variant="link"
            >
              All activity
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="divide-y px-0">
          {stats.recentFailures.length === 0 ? (
            <p className="px-(--card-spacing) pb-6 text-sm text-muted-foreground">
              No failures logged.
            </p>
          ) : (
            stats.recentFailures.map((item) => (
              <ActivityRow item={item} key={item.id} />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}
