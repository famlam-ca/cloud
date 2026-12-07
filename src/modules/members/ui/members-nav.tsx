"use client"

import type { Icon } from "@tabler/icons-react"
import { IconMail, IconShieldLock, IconUsers } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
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

  if (visibleTabs.length === 0) return null

  return (
    <Tabs className="relative w-full" value={activeTab}>
      <ScrollArea>
        <TabsList className="mb-[0.05rem] gap-2 px-0 sm:gap-4" variant="line">
          {visibleTabs.map((tab) => {
            const count = counts[tab.value]
            return (
              <TabsTrigger
                className="data-active:text-primary data-active:after:bg-primary! dark:data-active:text-primary cursor-pointer gap-2 text-sm sm:text-base"
                key={tab.value}
                nativeButton={false}
                render={
                  <Link
                    href={organizationPath(
                      slug,
                      tab.segment ? `members/${tab.segment}` : "members",
                    )}
                  />
                }
                value={tab.value}
              >
                <tab.icon aria-hidden="true" className="hidden sm:block" />
                {tab.label}
                {count !== undefined && count > 0 ? (
                  <Badge className="tabular-nums" variant="secondary">
                    {count}
                  </Badge>
                ) : null}
              </TabsTrigger>
            )
          })}
        </TabsList>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      <div className="absolute right-0 bottom-px left-0 border-b-2" />
    </Tabs>
  )
}
