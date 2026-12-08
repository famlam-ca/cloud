"use client"

import { IconPencil, IconSitemap } from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import * as React from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import { percent } from "../../helpers/format"
import { DetailList } from "../shared/detail-list"
import { FormDialog, useChanged } from "../shared/form-dialog"
import { UsageBar } from "../shared/stat-card"

type Network = inferRouterOutputs<AppRouter>["admin"]["network"]["list"][number]

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

function EditNetworkDialog({
  network,
  onOpenChange,
}: {
  network: Network | null
  onOpenChange: (open: boolean) => void
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const [name, setName] = React.useState("")
  const [dns, setDns] = React.useState("")
  const [dhcpEnabled, setDhcpEnabled] = React.useState(true)

  if (useChanged(network?.id) && network) {
    setName(network.name)
    setDns(network.dnsServers.join(", "))
    setDhcpEnabled(network.dhcpEnabled)
  }

  const update = api.admin.network.update.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("Network updated")
      onOpenChange(false)
      await utils.admin.network.invalidate()
    },
  })

  const dnsServers = dns
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const valid =
    name.trim() !== "" &&
    dnsServers.length > 0 &&
    dnsServers.length <= 4 &&
    dnsServers.every((s) => IPV4.test(s))

  return (
    <FormDialog
      canSubmit={valid}
      description="Gateway, subnet and VLAN mirror OPNsense and can't be changed here."
      onOpenChange={onOpenChange}
      onSubmit={() =>
        network &&
        update.mutate({
          dhcpEnabled,
          dnsServers,
          id: network.id,
          name: name.trim(),
        })
      }
      open={!!network}
      pending={update.isPending}
      submitLabel="Save network"
      title={`Edit ${network?.name ?? "network"}`}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
        <Input
          id={`${id}-name`}
          onChange={(e) => setName(e.target.value)}
          value={name}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-dns`}>DNS servers</FieldLabel>
        <Input
          className="font-mono"
          id={`${id}-dns`}
          onChange={(e) => setDns(e.target.value)}
          placeholder="192.168.80.1"
          value={dns}
        />
        <FieldDescription>
          Up to four IPv4 addresses, comma separated.
        </FieldDescription>
      </Field>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={`${id}-dhcp`}>DHCP</FieldLabel>
          <FieldDescription>
            Instances get their address from Kea.
          </FieldDescription>
        </FieldContent>
        <Switch
          checked={dhcpEnabled}
          id={`${id}-dhcp`}
          onCheckedChange={setDhcpEnabled}
        />
      </Field>
    </FormDialog>
  )
}

export function AdminNetworkList() {
  const [networks] = api.admin.network.list.useSuspenseQuery()
  const dhcp = api.admin.network.dhcp.useQuery(undefined, { retry: false })
  const [editing, setEditing] = React.useState<Network | null>(null)

  if (networks.length === 0) {
    return (
      <Empty className="bg-card border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IconSitemap />
          </EmptyMedia>
          <EmptyTitle>No networks</EmptyTitle>
          <EmptyDescription>
            Networks are created by the database seed from your OPNsense VLAN.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const pool = dhcp.data?.ok ? dhcp.data : null

  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {networks.map((network) => {
          // One cloud VLAN today, so the live Kea pool belongs to it.
          const size = pool?.poolSize ?? 0
          return (
            <Card key={network.id}>
              <CardHeader>
                <CardTitle>{network.name}</CardTitle>
                <CardDescription>
                  VLAN {network.vlanId} · {network.network}/{network.cidr}
                </CardDescription>
                <CardAction>
                  <Button
                    onClick={() => setEditing(network)}
                    size="sm"
                    variant="outline"
                  >
                    <IconPencil />
                    Edit
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span>DHCP pool</span>
                    <span className="text-muted-foreground text-xs">
                      {size
                        ? `${network.allocationCount} of ${size} addresses allocated`
                        : dhcp.isPending
                          ? "Reading Kea…"
                          : `${network.allocationCount} allocated · pool size unknown`}
                    </span>
                  </div>
                  <UsageBar value={percent(network.allocationCount, size)} />
                </div>
                <DetailList
                  items={[
                    {
                      label: "Gateway",
                      value: (
                        <span className="font-mono">{network.gateway}</span>
                      ),
                    },
                    {
                      label: "DNS",
                      value: (
                        <span className="font-mono">
                          {network.dnsServers.join(", ")}
                        </span>
                      ),
                    },
                    {
                      label: "DHCP",
                      value: network.dhcpEnabled ? (
                        <Badge variant="success">Enabled</Badge>
                      ) : (
                        <Badge variant="secondary">Disabled</Badge>
                      ),
                    },
                    {
                      label: "Pool",
                      value: (
                        <span className="font-mono">{pool?.pools ?? "—"}</span>
                      ),
                    },
                    { label: "Live instances", value: network.instanceCount },
                    {
                      label: "Kea reservations",
                      value: pool?.reservationCount ?? "—",
                    },
                  ]}
                />
                {dhcp.data && !dhcp.data.ok ? (
                  <p className="text-destructive text-xs">
                    OPNsense unreachable: {dhcp.data.error}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          )
        })}
      </div>
      <EditNetworkDialog
        network={editing}
        onOpenChange={(open) => !open && setEditing(null)}
      />
    </>
  )
}
