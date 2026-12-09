"use client"

import type { Icon } from "@tabler/icons-react"
import { IconMail, IconShieldLock, IconUsers } from "@tabler/icons-react"
import { usePathname } from "next/navigation"

import { PageTabs } from "@/components/page-tabs"
import { api } from "@/lib/api/client"
import {
  organizationPath,
  organizationSlugFromPath,
} from "@/lib/organization-path"
import type { PermissionKey } from "@/server/permissions/registry"

type TabKey = "invitations" | "members" | "roles"

const MEMBERS_TABS: {
  icon: Icon
  label: string
  /** Hidden from the nav without it; the page itself still enforces access. */
  permission: PermissionKey
  /** Path below `/members`; empty for the index page. */
  segment: string
  value: TabKey
}[] = [
  {
    icon: IconUsers,
    label: "Members",
    permission: "access:read",
    segment: "",
    value: "members",
  },
  {
    icon: IconShieldLock,
    label: "Roles",
    permission: "access:read",
    segment: "roles",
    value: "roles",
  },
  {
    icon: IconMail,
    label: "Invitations",
    permission: "access:read",
    segment: "invitations",
    value: "invitations",
  },
]

export function MembersNav() {
  const pathname = usePathname()
  const slug = organizationSlugFromPath(pathname) ?? ""
  const basePath = organizationPath(slug, "members")

  const { data: access } = api.access.forOrg.useQuery()
  const { data: members } = api.access.members.useQuery()
  const { data: invitations } = api.invitation.list.useQuery()

  const counts: Partial<Record<TabKey, number>> = {
    invitations: invitations?.length,
    members: members?.length,
  }

  const visibleTabs = MEMBERS_TABS.filter((tab) =>
    access?.permissions.includes(tab.permission),
  )

  const subPath = pathname.slice(basePath.length).replace(/^\/+/, "")
  const activeTab =
    MEMBERS_TABS.find(
      (tab) =>
        tab.segment !== "" &&
        (subPath === tab.segment || subPath.startsWith(`${tab.segment}/`)),
    )?.value ?? "members"

  return (
    <PageTabs
      label="Members sections"
      tabs={visibleTabs.map((tab) => ({
        active: tab.value === activeTab,
        count: counts[tab.value],
        href: organizationPath(
          slug,
          tab.segment ? `members/${tab.segment}` : "members",
        ),
        icon: tab.icon,
        label: tab.label,
      }))}
    />
  )
}
