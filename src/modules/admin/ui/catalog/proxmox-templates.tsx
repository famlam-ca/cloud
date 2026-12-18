"use client"

import { IconPlus } from "@tabler/icons-react"
import * as React from "react"

import { QueryError } from "@/components/query-error"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import { slugify } from "@/lib/slugify"

import type { TemplateValues } from "./template-form"
import { TemplateFormDialog } from "./template-form"

/** Templates that exist in Proxmox, so registering one is a click away. */
export function ProxmoxTemplates() {
  const query = api.admin.template.proxmoxTemplates.useQuery(undefined, {
    retry: false,
  })
  const [defaults, setDefaults] =
    React.useState<Partial<TemplateValues> | null>(null)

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

  const { range, templates } = query.data

  return (
    <Card>
      <CardHeader>
        <CardTitle>Templates in Proxmox</CardTitle>
        <CardDescription>
          VMs marked as templates in the VMID range {range[0]}–{range[1]}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No templates found in that range.
          </p>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-3">VMID</TableHead>
                  <TableHead className="px-3">Name in Proxmox</TableHead>
                  <TableHead className="hidden px-3 sm:table-cell">
                    Node
                  </TableHead>
                  <TableHead className="px-3">Registered as</TableHead>
                  <TableHead className="w-12 px-3" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((t) => (
                  <TableRow key={t.vmid}>
                    <TableCell className="px-3 font-mono">{t.vmid}</TableCell>
                    <TableCell className="px-3">{t.name ?? "—"}</TableCell>
                    <TableCell className="hidden px-3 sm:table-cell">
                      {t.node ?? "—"}
                    </TableCell>
                    <TableCell className="px-3">
                      {t.registeredAs ? (
                        <Badge variant="success">{t.registeredAs}</Badge>
                      ) : (
                        <Badge variant="warning">Not registered</Badge>
                      )}
                    </TableCell>
                    <TableCell className="px-3 text-right">
                      {t.registeredAs ? null : (
                        <Button
                          onClick={() =>
                            setDefaults({
                              name: t.name ?? "",
                              pveVmid: t.vmid,
                              slug: slugify(t.name ?? `template-${t.vmid}`),
                            })
                          }
                          size="xs"
                          variant="outline"
                        >
                          <IconPlus />
                          Register
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      <TemplateFormDialog
        defaults={defaults ?? undefined}
        onOpenChange={(open) => !open && setDefaults(null)}
        open={!!defaults}
      />
    </Card>
  )
}
