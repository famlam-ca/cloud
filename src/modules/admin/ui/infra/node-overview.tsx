"use client"

import { QueryError } from "@/components/query-error"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api } from "@/lib/api/client"

import { formatBytes, formatDuration, percent } from "../../helpers/format"
import { ServiceHealth } from "../dashboard/dashboard"
import { DetailList } from "../shared/detail-list"
import { UsageBar } from "../shared/stat-card"

function Meter({
  label,
  total,
  used,
}: {
  label: string
  total: number
  used: number
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="text-xs text-muted-foreground">
          {formatBytes(used)} of {formatBytes(total)}
        </span>
      </div>
      <UsageBar value={percent(used, total)} />
    </div>
  )
}

export function NodeOverview() {
  const query = api.admin.infra.node.useQuery(undefined, {
    refetchInterval: 15_000,
    retry: false,
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Proxmox node</CardTitle>
            <CardDescription>
              {query.data
                ? `${query.data.name} · ${query.data.pveVersion ?? "unknown version"}`
                : "Live status"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {query.isPending ? (
              <Skeleton className="h-40" />
            ) : query.error ? (
              <QueryError
                message={query.error.message}
                onRetry={() => void query.refetch()}
                title="Proxmox is unreachable"
              />
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="flex flex-col gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span>CPU</span>
                      <span className="text-xs text-muted-foreground">
                        {Math.round(query.data.cpu * 100)}% of {query.data.cpus}{" "}
                        threads
                      </span>
                    </div>
                    <UsageBar value={Math.round(query.data.cpu * 100)} />
                  </div>
                  <Meter
                    label="Memory"
                    total={query.data.memory.total}
                    used={query.data.memory.used}
                  />
                  <Meter
                    label="Root filesystem"
                    total={query.data.rootfs.total}
                    used={query.data.rootfs.used}
                  />
                </div>
                <DetailList
                  items={[
                    { label: "CPU model", value: query.data.cpuModel ?? "—" },
                    { label: "Kernel", value: query.data.kernel ?? "—" },
                    {
                      label: "Uptime",
                      value: formatDuration(query.data.uptime),
                    },
                    {
                      label: "Load",
                      value: query.data.loadAverage.join(" / ") || "—",
                    },
                    {
                      label: "VMs",
                      value: `${query.data.vms.running} running of ${query.data.vms.total} · ${query.data.vms.pool} in the cloud pool`,
                    },
                  ]}
                />
              </div>
            )}
          </CardContent>
        </Card>
        <ServiceHealth />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Storage</CardTitle>
          <CardDescription>Storages visible to the node</CardDescription>
        </CardHeader>
        <CardContent>
          {query.data ? (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3">Storage</TableHead>
                    <TableHead className="hidden px-3 md:table-cell">
                      Content
                    </TableHead>
                    <TableHead className="w-1/3 px-3">Usage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.storage.map((s) => (
                    <TableRow key={s.name}>
                      <TableCell className="px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{s.name}</span>
                          <Badge variant="secondary">{s.type}</Badge>
                          {s.isBackupTarget ? <Badge>Backups</Badge> : null}
                          {s.shared ? (
                            <Badge variant="outline">Shared</Badge>
                          ) : null}
                          {!s.active ? (
                            <Badge variant="destructive">Inactive</Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden px-3 text-xs text-muted-foreground md:table-cell">
                        {s.content ?? "—"}
                      </TableCell>
                      <TableCell className="px-3">
                        {s.total ? (
                          <div className="space-y-1">
                            <UsageBar value={percent(s.used, s.total)} />
                            <p className="text-xs text-muted-foreground">
                              {formatBytes(s.used)} of {formatBytes(s.total)}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <Skeleton className="h-32" />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
