"use client"

import { IconCircleCheck } from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import { QueryError } from "@/components/query-error"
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

import { ConfirmDialog } from "../shared/confirm-dialog"
import { useReleaseAllocation } from "./allocation-list"

function AllClear({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <IconCircleCheck className="size-4 stroke-green-500" />
      {text}
    </p>
  )
}

export function AllocationReconcile() {
  const utils = api.useUtils()
  const query = api.admin.allocation.reconcile.useQuery(undefined, {
    retry: false,
  })
  const { dialog, setReleasing } = useReleaseAllocation()
  const [stray, setStray] = React.useState<string | null>(null)

  const releaseReservation =
    api.admin.allocation.releaseReservation.useMutation({
      onError: (error) => toast.error(error.message),
      async onSuccess(data) {
        toast.success(`Reservation for ${data.ipAddress} removed`)
        setStray(null)
        await utils.admin.allocation.invalidate()
      },
    })

  if (query.isPending) return <Skeleton className="h-64" />
  if (query.error) {
    return (
      <QueryError
        message={query.error.message}
        onRetry={() => void query.refetch()}
      />
    )
  }

  const { dhcpError, orphanedAllocations, strayReservations } = query.data

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Orphaned allocations</CardTitle>
          <CardDescription>
            Addresses still allocated in the database to an instance that is
            gone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {orphanedAllocations.length === 0 ? (
            <AllClear text="Every allocation belongs to an instance." />
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3">Address</TableHead>
                    <TableHead className="px-3">Last instance</TableHead>
                    <TableHead className="w-24 px-3" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orphanedAllocations.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="px-3 font-mono">
                        {a.ipAddress}
                      </TableCell>
                      <TableCell className="px-3">
                        {a.instance?.hostname ?? "—"}
                      </TableCell>
                      <TableCell className="px-3 text-right">
                        <Button
                          onClick={() => setReleasing(a)}
                          size="xs"
                          variant="destructive"
                        >
                          Release
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stray Kea reservations</CardTitle>
          <CardDescription>
            Reservations on the cloud subnet that no allocation knows about.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {dhcpError ? (
            <p className="text-sm text-destructive">
              OPNsense unreachable: {dhcpError}
            </p>
          ) : strayReservations.length === 0 ? (
            <AllClear text="Kea and the database agree." />
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3">Address</TableHead>
                    <TableHead className="px-3">Hostname</TableHead>
                    <TableHead className="hidden px-3 md:table-cell">
                      MAC
                    </TableHead>
                    <TableHead className="w-24 px-3" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {strayReservations.map((r) => (
                    <TableRow key={r.ipAddress}>
                      <TableCell className="px-3 font-mono">
                        {r.ipAddress}
                      </TableCell>
                      <TableCell className="px-3">
                        {r.hostname || "—"}
                      </TableCell>
                      <TableCell className="hidden px-3 font-mono text-xs md:table-cell">
                        {r.hwAddress}
                      </TableCell>
                      <TableCell className="px-3 text-right">
                        <Button
                          onClick={() => setStray(r.ipAddress)}
                          size="xs"
                          variant="destructive"
                        >
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {dialog}
      <ConfirmDialog
        confirmLabel="Remove reservation"
        description="Deletes the Kea lease and reservation for this address on OPNsense. Make sure nothing outside the platform relies on it."
        destructive
        onConfirm={() =>
          stray && releaseReservation.mutate({ ipAddress: stray })
        }
        onOpenChange={(open) => !open && setStray(null)}
        open={!!stray}
        pending={releaseReservation.isPending}
        title={`Remove reservation for ${stray ?? ""}?`}
      />
    </div>
  )
}
