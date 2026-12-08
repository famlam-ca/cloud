"use client"

import {
  IconActivity,
  IconApi,
  IconApiApp,
  IconChevronRight,
  IconHeartHandshake,
  IconKey,
  IconLayoutDashboard,
  IconMail,
  IconPlus,
  IconSearch,
  IconServer2,
  IconSettings2,
  IconShieldLock,
  IconSparkles2,
  IconTimeline,
  IconUpload,
  IconUsers,
} from "@tabler/icons-react"
import type { Organization } from "better-auth/plugins"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Icons } from "@/components/icons"
import { FooterNav } from "@/components/sidebar/footer-nav"
import { MainNav } from "@/components/sidebar/main-nav"
import type { NavItem } from "@/components/sidebar/types"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { APP_NAME } from "@/constants/app"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { getApiVersion, getBaseUrl } from "@/lib/utils"
import { OrgSwitcher } from "@/modules/organizations/layout/sidebar/org-switcher"
import type { PermissionKey } from "@/server/permissions/registry"

type NavItems = {
  footer: NavItem[]
  main: NavItem[]
  settings: NavItem[]
}

interface DashboardSidebarProps {
  /**
   * `instance:read` can be granted on single instances, which the org-wide
   * permissions do not show, so the server works this one out.
   */
  canViewInstances: boolean
  org: Pick<Organization, "id" | "name" | "slug" | "logo">
}

export function DashboardSidebar({
  canViewInstances,
  org,
}: DashboardSidebarProps) {
  const pathname = usePathname()
  const orgPath = (path = "") => organizationPath(org.slug, path)

  const { data: orgAccess } = api.access.forOrg.useQuery()

  const has = (permission: PermissionKey) =>
    orgAccess?.permissions.includes(permission) ?? false

  const canViewMembers = has("access:read")
  const canViewActivity = has("activity:read")
  const canViewSshKeys = has("sshKey:read")
  const canCreateSshKeys = has("sshKey:create")
  const canCreateInstances = has("instance:create") && has("sshKey:read")
  const canUseApiKeys =
    orgAccess?.permissions.some(
      (p) => p === "apiKey:create" || p === "apiKey:read",
    ) ?? false

  const NAV_ITEMS: NavItems = {
    footer: [
      {
        href: "https://hub.famlam.ca",
        icon: IconHeartHandshake,
        isActive: false,
        label: "HHN Hub",
      },
      {
        href: "https://wiki.famlam.ca",
        icon: IconSearch,
        isActive: false,
        label: "Wiki",
      },
      {
        href: `${getBaseUrl()}/roadmap`,
        icon: IconTimeline,
        isActive: pathname === "/roadmap",
        label: "Roadmap",
      },
      {
        extra: {
          render: <SidebarMenuBadge>v{getApiVersion()}</SidebarMenuBadge>,
        },
        href: `${getBaseUrl()}/api/v${getApiVersion()}`,
        icon: IconApi,
        isActive: false,
        label: "API Docs",
      },
    ],
    main: [
      {
        href: orgPath(),
        icon: IconLayoutDashboard,
        isActive: pathname === orgPath(),
        label: "Overview",
      },
      ...(canViewInstances
        ? [
            {
              href: orgPath("instances"),
              icon: IconServer2,
              isActive: pathname.startsWith(orgPath("instances")),
              label: "Instances",
              subItems: canCreateInstances
                ? [
                    {
                      href: orgPath("instances/create"),
                      icon: IconPlus,
                      isActive: pathname.startsWith(
                        orgPath("instances/create"),
                      ),
                      label: "Create Instance",
                    },
                  ]
                : undefined,
            },
          ]
        : []),
      ...(canViewSshKeys
        ? [
            {
              extra: canCreateSshKeys
                ? {
                    render: (
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<SidebarMenuAction />}>
                          <IconChevronRight />
                          <span className="sr-only">Create SSH Key</span>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" side="right">
                          <DropdownMenuItem
                            render={
                              <Link
                                href={
                                  `${orgPath("ssh-keys")}?new=generate` as Route
                                }
                              />
                            }
                          >
                            <IconSparkles2 /> Generate New
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            render={
                              <Link
                                href={
                                  `${orgPath("ssh-keys")}?new=import` as Route
                                }
                              />
                            }
                          >
                            <IconUpload /> Import Existing
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ),
                  }
                : undefined,
              href: orgPath("ssh-keys"),
              icon: IconKey,
              isActive: pathname.startsWith(orgPath("ssh-keys")),
              label: "SSH Keys",
            },
          ]
        : []),
      ...(canUseApiKeys
        ? [
            {
              href: orgPath("api-keys"),
              icon: IconApiApp,
              isActive: pathname.startsWith(orgPath("api-keys")),
              label: "API Keys",
            },
          ]
        : []),
      ...(canViewMembers
        ? [
            {
              href: orgPath("members"),
              icon: IconUsers,
              isActive: pathname.startsWith(orgPath("members")),
              label: "Members",
              subItems: [
                {
                  href: orgPath("members/roles"),
                  icon: IconShieldLock,
                  isActive: pathname.startsWith(orgPath("members/roles")),
                  label: "Invite Member",
                },
                {
                  href: orgPath("members/invitations"),
                  icon: IconMail,
                  isActive: pathname.startsWith(orgPath("members/invitations")),
                  label: "Invite Member",
                },
              ],
            },
          ]
        : []),
      ...(canViewActivity
        ? [
            {
              href: orgPath("activity"),
              icon: IconActivity,
              isActive: pathname.startsWith(orgPath("activity")),
              label: "Activity",
            },
          ]
        : []),
    ],
    settings: [
      {
        href: "/u/settings",
        icon: IconSettings2,
        isActive: pathname.startsWith(orgPath("settings")),
        label: "General Settings",
      },
    ],
  }

  return (
    <Sidebar className="pr-4" collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="gap-2.5 bg-transparent! p-2 group-data-[collapsible=icon]:p-0! [&_svg]:size-4 [&>svg]:size-8"
              render={<Link href={orgPath()} />}
              size="lg"
            >
              <Icons.logo />
              <div className="flex flex-col items-start">
                <span className="text-lg font-semibold text-nowrap">
                  {APP_NAME}
                </span>
                <span className="text-xs font-light text-nowrap">
                  Dashboard
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
        <OrgSwitcher org={org} />
        <MainNav items={NAV_ITEMS.main} title="Organization" />
        <MainNav items={NAV_ITEMS.settings} title="Settings" />
      </SidebarContent>
      <SidebarFooter className="px-0">
        <FooterNav items={NAV_ITEMS.footer} title="Resources" />
      </SidebarFooter>
    </Sidebar>
  )
}
