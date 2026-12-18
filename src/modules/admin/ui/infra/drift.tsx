"use client"

import { IconCircleCheck } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"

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

import { InstanceStatus } from "../shared/status"

function AllClear({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <IconCircleCheck className="size-4 stroke-green-500" />
      {text}
    </p>
  )
}

function Section({
  children,
  description,
  title,
}: {
  children: React.ReactNode
  description: string
  title: string
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function Drift() {
  const query = api.admin.infra.drift.useQuery(undefined, { retry: false })

  if (query.isPending) return <Skeleton className="h-64" />
  if (query.error) {
    return (
      <QueryError
        message={query.error.message}
        onRetry={() => void query.refetch()}
        title="Proxmox is unreachable"
      />
    )
  }

  const { missingVms, orphanVms, pool, statusMismatches } = query.data

  return (
    <div className="flex flex-col gap-4">
      <Section
        description={`VMs in the ${pool} pool that no instance owns. Clean them up in Proxmox if they're leftovers.`}
        title="Orphaned VMs"
      >
        {orphanVms.length === 0 ? (
          <AllClear text="Every VM in the pool belongs to an instance." />
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-3">VMID</TableHead>
                  <TableHead className="px-3">Name</TableHead>
                  <TableHead className="px-3">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orphanVms.map((vm) => (
                  <TableRow key={vm.vmid}>
                    <TableCell className="px-3 font-mono">{vm.vmid}</TableCell>
                    <TableCell className="px-3">{vm.name ?? "—"}</TableCell>
                    <TableCell className="px-3">
                      <Badge variant="outline">{vm.status ?? "unknown"}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      <Section
        description="Instances the database still tracks whose VM is gone from Proxmox."
        title="Missing VMs"
      >
        {missingVms.length === 0 ? (
          <AllClear text="Every tracked instance has a VM." />
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-3">Instance</TableHead>
                  <TableHead className="px-3">VMID</TableHead>
                  <TableHead className="px-3">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {missingVms.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="px-3">
                      <Link
                        className="hover:underline"
                        href={`/admin/instances/${i.id}` as Route}
                      >
                        {i.hostname}
                      </Link>
                    </TableCell>
                    <TableCell className="px-3 font-mono">
                      {i.pveVmid}
                    </TableCell>
                    <TableCell className="px-3">
                      <InstanceStatus status={i.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      <Section
        description="Power state differs between the database and Proxmox. Use Refresh status on the instance to settle it."
        title="Status mismatches"
      >
        {statusMismatches.length === 0 ? (
          <AllClear text="Power states agree." />
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-3">Instance</TableHead>
                  <TableHead className="px-3">Database</TableHead>
                  <TableHead className="px-3">Proxmox</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {statusMismatches.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="px-3">
                      <Link
                        className="hover:underline"
                        href={`/admin/instances/${m.id}` as Route}
                      >
                        {m.hostname}
                      </Link>
                    </TableCell>
                    <TableCell className="px-3">
                      <InstanceStatus status={m.database} />
                    </TableCell>
                    <TableCell className="px-3">
                      <Badge variant="outline">{m.proxmox}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
    </div>
  )
}
