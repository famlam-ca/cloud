"use client"

import {
  IconApiApp,
  IconKey,
  IconMapPin,
  IconServer2,
  IconShield,
  IconUsers,
  IconWall,
} from "@tabler/icons-react"

import type { StatTileProps } from "@/components/stat-tile"
import { StatTile } from "@/components/stat-tile"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { RECENT_INSTANCES_INPUT } from "@/modules/organizations/helpers/overview"

export function OverviewStatTiles({
  canViewInstances,
  slug,
}: {
  canViewInstances: boolean
  slug: string
}) {
  // Same query (and cache entry) as the recent instances card.
  const { data: instances } = api.instance.list.useInfiniteQuery(
    RECENT_INSTANCES_INPUT,
    {
      enabled: canViewInstances,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    },
  )
  const runningCount = instances
    ? instances.pages
        .flatMap((page) => page.items)
        .filter((instance) => instance.status === "running").length
    : null
  const [summary] = api.organization.resourceSummary.useSuspenseQuery()
  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const has = (permission: string) => orgAccess.permissions.includes(permission)
  const linkIf = (allowed: boolean, path: string) =>
    allowed ? organizationPath(slug, path) : undefined
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`

  const tiles: StatTileProps[] = [
    {
      hint:
        runningCount !== null && summary.instanceCount
          ? `${runningCount} running`
          : undefined,
      href: linkIf(canViewInstances, "instances"),
      icon: IconServer2,
      label: "Instances",
      value: summary.instanceCount,
    },
    {
      // TODO: add allocation page and link to it here
      icon: IconMapPin,
      label: "Public IPs",
      value: summary.primaryIpCount,
    },
    summary.securityGroupCount !== null
      ? {
          hint:
            summary.firewallRuleCount !== null
              ? `+ ${plural(summary.firewallRuleCount, "instance rule")}`
              : undefined,
          href: organizationPath(slug, "security-groups"),
          icon: IconShield,
          label: "Security groups",
          value: summary.securityGroupCount,
        }
      : {
          href: linkIf(canViewInstances, "instances"),
          icon: IconWall,
          label: "Firewall rules",
          value: summary.firewallRuleCount,
        },
    {
      href: linkIf(has("sshKey:read"), "ssh-keys"),
      icon: IconKey,
      label: "SSH keys",
      value: summary.sshKeyCount,
    },
    {
      href: linkIf(has("apiKey:read") || has("apiKey:create"), "api-keys"),
      icon: IconApiApp,
      label: "API keys",
      value: summary.apiKeyCount,
    },
    {
      href: linkIf(has("access:read"), "members"),
      icon: IconUsers,
      label: "Members",
      value: summary.memberCount,
    },
  ]

  // `null` means the caller may not see that number at all.
  const visible = tiles.filter((tile) => tile.value !== null)

  return (
    <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {visible.map((tile) => (
        <StatTile key={tile.label} {...tile} />
      ))}
    </section>
  )
}
