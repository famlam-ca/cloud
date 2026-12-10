"use client"

import type { Icon } from "@tabler/icons-react"
import {
  IconDatabaseExport,
  IconLayoutDashboard,
  IconTerminal2,
  IconWall,
} from "@tabler/icons-react"
import type { Route } from "next"
import { usePathname } from "next/navigation"

import { PageTabs } from "@/components/page-tabs"
import { api } from "@/lib/api/client"
import { organizationSlugFromPath } from "@/lib/organization-path"
import type { PermissionKey } from "@/server/permissions/registry"

const INSTANCE_DETAILS_TABS: {
  icon: Icon
  label: string
  permission?: PermissionKey
  value: string
}[] = [
  { icon: IconLayoutDashboard, label: "Overview", value: "overview" },
  { icon: IconTerminal2, label: "Access", value: "access" },
  // { label: "Graphs", value: "graphs" },
  {
    icon: IconDatabaseExport,
    label: "Backups",
    permission: "instance:backup",
    value: "backups",
  },
  // { label: "Snapshots", value: "snapshots" },
  // { label: "Networking", value: "networking" },
  {
    icon: IconWall,
    label: "Firewall",
    permission: "firewall:read",
    value: "firewall",
  },
  // { label: "Volumes", value: "volumes" },
  // { label: "Power", value: "power" },
  // { label: "Rescue", value: "rescue" },
  // { label: "ISO Images", value: "images" },
  // { label: "Rescale", value: "rescale" },
  // { label: "Rebuild", value: "rebuild" },
  // { label: "Delete", value: "delete" },
]

export function InstanceDetailsTabs({ instanceId }: { instanceId: string }) {
  const pathname = usePathname()
  const slug = pathname ? organizationSlugFromPath(pathname) : undefined
  const instancePath = slug ? `/orgs/${slug}/instances/${instanceId}` : ""

  const { data: access } = api.access.forInstance.useQuery({ instanceId })
  const visibleTabs = INSTANCE_DETAILS_TABS.filter(
    (tab) => !tab.permission || access?.permissions.includes(tab.permission),
  )

  const activeTab =
    INSTANCE_DETAILS_TABS.find((tab) =>
      pathname?.startsWith(`${instancePath}/${tab.value}`),
    )?.value || "overview"

  return (
    <PageTabs
      label="Instance sections"
      tabs={visibleTabs.map((tab) => ({
        active: tab.value === activeTab,
        href: `${instancePath}/${tab.value === "overview" ? "" : tab.value}` as Route,
        icon: tab.icon,
        label: tab.label,
      }))}
    />
  )
}
