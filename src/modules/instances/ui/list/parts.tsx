"use client"

import {
  IconCopy,
  IconDatabaseExport,
  IconDots,
  IconExternalLink,
  IconShieldLock,
  IconTerminal2,
} from "@tabler/icons-react"
import { cn } from "cn"
import { CpuIcon, HardDriveIcon, MemoryStickIcon } from "lucide-react"
import type { Route } from "next"
import Link from "next/link"
import type * as React from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { organizationPath } from "@/lib/organization-path"
import {
  formatMemory,
  getOperatingSystemFamilyIcon,
} from "@/modules/catalog/helpers/display"
import {
  canRequestPowerAction,
  formatInstanceStatus,
  getInstanceStatusAnimation,
  getInstanceStatusBadgeVariant,
  getInstanceStatusColor,
} from "@/modules/instances/helpers/status"
import {
  POWER_ACTION_LABELS,
  useInstancePowerAction,
} from "@/modules/instances/hooks/use-instance-power-action"
import type {
  InstanceListItem,
  InstanceStatusEnum,
} from "@/modules/instances/schemas/instance"
import { IPAddress } from "@/modules/instances/ui/shared/ip-address"
import { POWER_ACTIONS } from "@/modules/instances/ui/shared/power-actions"

export function instanceHref(slug: string, id: string, sub = "") {
  return organizationPath(slug, `instances/${id}${sub}`) as Route
}

export function primaryIp(instance: InstanceListItem) {
  return (
    instance.ipAllocations.find((allocation) => allocation.isPrimary) ??
    instance.ipAllocations[0]
  )?.ipAddress
}

export function StatusDot({
  className,
  status,
}: {
  className?: string
  status: InstanceStatusEnum
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        getInstanceStatusColor(status),
        getInstanceStatusAnimation(status),
        className,
      )}
    />
  )
}

export function InstanceStatusBadge({
  status,
}: {
  status: InstanceStatusEnum
}) {
  return (
    <Badge
      className="h-5.5 px-2"
      variant={getInstanceStatusBadgeVariant(status)}
    >
      <StatusDot className="size-1.5" status={status} />
      {formatInstanceStatus(status)}
    </Badge>
  )
}

/**
 * OS logo tile, hostname and OS name. The hostname link stretches over the
 * whole row (`after:absolute`), so the row's parent must be `relative`;
 * interactive cells opt out with `relative z-10`.
 */
export function InstanceIdentity({
  instance,
  slug,
}: {
  instance: InstanceListItem
  slug: string
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="bg-muted relative flex size-10 shrink-0 items-center justify-center rounded-lg">
        <IconSlot
          className="size-5"
          icon={getOperatingSystemFamilyIcon(
            instance.operatingSystem?.release.family,
          )}
        />
        <StatusDot
          className="ring-card absolute -right-0.5 -bottom-0.5 size-2.5 ring-2"
          status={instance.status}
        />
      </span>
      <div className="min-w-0">
        <Link
          className="group-hover/row:text-primary focus-visible:ring-ring/50 block truncate rounded-sm font-medium transition-colors outline-none after:absolute after:inset-0 focus-visible:ring-[3px]"
          href={instanceHref(slug, instance.id)}
        >
          {instance.hostname}
        </Link>
        <p className="text-muted-foreground truncate text-xs">
          {instance.operatingSystem?.name ?? "Unknown image"}
        </p>
      </div>
    </div>
  )
}

function IconSlot({
  className,
  icon: SlotIcon,
}: {
  className?: string
  icon: React.ComponentType<{ "aria-hidden"?: boolean; className?: string }>
}) {
  return <SlotIcon aria-hidden className={className} />
}

export function ResourceSummary({
  className,
  instance,
}: {
  className?: string
  instance: Pick<InstanceListItem, "cores" | "disk" | "memory">
}) {
  const items = [
    { icon: CpuIcon, label: "vCPU", value: `${instance.cores} vCPU` },
    {
      icon: MemoryStickIcon,
      label: "Memory",
      value: formatMemory(instance.memory),
    },
    { icon: HardDriveIcon, label: "Disk", value: `${instance.disk} GB` },
  ]

  return (
    <ul
      className={cn(
        "text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums",
        className,
      )}
    >
      {items.map(({ icon: ItemIcon, label, value }) => (
        <li className="inline-flex items-center gap-1" key={label}>
          <ItemIcon aria-hidden className="size-3.5 opacity-70" />
          <span className="sr-only">{label}: </span>
          {value}
        </li>
      ))}
    </ul>
  )
}

/** The primary IP, hidden until revealed; sits above the row's link. */
export function InstanceIp({ ip }: { ip: string | undefined }) {
  if (!ip) {
    return <span className="text-muted-foreground text-sm">Not assigned</span>
  }

  return (
    <IPAddress
      className="relative z-10 -ml-1.5"
      ipAddress={ip}
      showGlobe={false}
    />
  )
}

export function InstanceRowActions({
  instance,
  slug,
}: {
  instance: InstanceListItem
  slug: string
}) {
  const { copyToClipboard } = useCopyToClipboard()
  const power = useInstancePowerAction()
  const ip = primaryIp(instance)

  const has = (permission: string) => instance.permissions.includes(permission)
  const canPower = has("instance:power")

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={`Actions for ${instance.hostname}`}
            className="relative z-10"
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <IconDots />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">
            {instance.hostname}
          </DropdownMenuLabel>
          <DropdownMenuItem
            render={<Link href={instanceHref(slug, instance.id)} />}
          >
            <IconExternalLink /> Open
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<Link href={instanceHref(slug, instance.id, "/access")} />}
          >
            <IconTerminal2 /> Access
          </DropdownMenuItem>
          {has("instance:backup") && (
            <DropdownMenuItem
              render={
                <Link href={instanceHref(slug, instance.id, "/backups")} />
              }
            >
              <IconDatabaseExport /> Backups
            </DropdownMenuItem>
          )}
          {has("firewall:read") && (
            <DropdownMenuItem
              render={
                <Link href={instanceHref(slug, instance.id, "/firewall")} />
              }
            >
              <IconShieldLock /> Firewall
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        {canPower && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Power</DropdownMenuLabel>
              {POWER_ACTIONS.map(({ action, icon: ActionIcon }) => (
                <DropdownMenuItem
                  className={cn(
                    action === "stop" &&
                      "text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive",
                  )}
                  disabled={
                    power.isPending ||
                    !canRequestPowerAction(instance.status, action)
                  }
                  key={action}
                  onClick={() => power.run(action, instance.id)}
                >
                  <ActionIcon /> {POWER_ACTION_LABELS[action].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {ip && (
            <DropdownMenuItem onClick={() => copyToClipboard(ip)}>
              <IconCopy /> Copy IP address
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => copyToClipboard(instance.id)}>
            <IconCopy /> Copy ID
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
