"use client"

import {
  IconActivity,
  IconApi,
  IconApiApp,
  IconChevronRight,
  IconKey,
  IconLayoutDashboard,
  IconMail,
  IconPlus,
  IconServer2,
  IconSettings2,
  IconShield,
  IconShieldLock,
  IconSparkles2,
  IconTimeline,
  IconUpload,
  IconUsers,
} from "@tabler/icons-react"
import type { Organization } from "better-auth/plugins"
import { cn } from "cn"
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

/**
 * Restyles the shared `MainNav`/`FooterNav` to match the client area: the
 * sidebar sits on the page background and the active item is a raised card
 * pill, like `PageTabs`. Scoped here so the admin sidebar keeps its look.
 */
const NAV_CLASSES = cn(
  // Group labels read like the section headings on client pages.
  "**:data-[slot=sidebar-group-label]:text-muted-foreground **:data-[slot=sidebar-group-label]:font-medium **:data-[slot=sidebar-group-label]:tracking-normal **:data-[slot=sidebar-group-label]:normal-case",
  // Top-level items.
  "**:data-[slot=sidebar-menu-button]:text-muted-foreground **:data-[slot=sidebar-menu-button]:not-data-active:hover:bg-foreground/5! **:data-[slot=sidebar-menu-button]:not-data-active:hover:text-foreground! **:data-[slot=sidebar-menu-button]:rounded-lg **:data-[slot=sidebar-menu-button]:transition-[color,background-color,box-shadow,width,height,padding]",
  "**:data-[slot=sidebar-menu-button]:data-active:bg-card! **:data-[slot=sidebar-menu-button]:data-active:text-foreground! **:data-[slot=sidebar-menu-button]:data-active:ring-foreground/5 **:data-[slot=sidebar-menu-button]:data-active:shadow-sm **:data-[slot=sidebar-menu-button]:data-active:ring-1 **:data-[slot=sidebar-menu-button]:data-active:[&_svg]:text-primary",
  // Sub-items (e.g. Members > Roles).
  "**:data-[slot=sidebar-menu-sub]:border-foreground/10",
  "**:data-[slot=sidebar-menu-sub-button]:text-muted-foreground **:data-[slot=sidebar-menu-sub-button]:not-data-active:hover:bg-foreground/5! **:data-[slot=sidebar-menu-sub-button]:not-data-active:hover:text-foreground! **:data-[slot=sidebar-menu-sub-button]:rounded-lg **:data-[slot=sidebar-menu-sub-button]:[&>svg]:text-current",
  "**:data-[slot=sidebar-menu-sub-button]:data-active:bg-card! **:data-[slot=sidebar-menu-sub-button]:data-active:text-foreground! **:data-[slot=sidebar-menu-sub-button]:data-active:font-medium **:data-[slot=sidebar-menu-sub-button]:data-active:ring-foreground/5 **:data-[slot=sidebar-menu-sub-button]:data-active:shadow-sm **:data-[slot=sidebar-menu-sub-button]:data-active:ring-1 **:data-[slot=sidebar-menu-sub-button]:data-active:[&>svg]:text-primary",
  // Trailing actions and badges.
  "**:data-[slot=sidebar-menu-action]:text-muted-foreground **:data-[slot=sidebar-menu-action]:hover:bg-foreground/5! **:data-[slot=sidebar-menu-action]:hover:text-foreground!",
  "**:data-[slot=sidebar-menu-badge]:text-muted-foreground",
)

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
  const canEditOrg = has("organization:update")
  const canViewSshKeys = has("sshKey:read")
  const canCreateSshKeys = has("sshKey:create")
  const canViewSecurityGroups = has("securityGroup:read")
  const canCreateSecurityGroups = has("securityGroup:create")
  const canCreateInstances = has("instance:create") && has("sshKey:read")
  const canUseApiKeys =
    orgAccess?.permissions.some(
      (p) => p === "apiKey:create" || p === "apiKey:read",
    ) ?? false

  const NAV_ITEMS: NavItems = {
    footer: [
      {
        href: `${getBaseUrl()}/roadmap`,
        icon: IconTimeline,
        isActive: pathname === "/roadmap",
        label: "Roadmap",
      },
      {
        extra: {
          render: (
            <SidebarMenuBadge className="bg-foreground/5 rounded-full px-1.5">
              v{getApiVersion()}
            </SidebarMenuBadge>
          ),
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
                      label: "New instance",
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
                          <IconChevronRight className="text-sidebar-foreground" />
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
              label: "SSH keys",
            },
          ]
        : []),
      ...(canViewSecurityGroups
        ? [
            {
              extra: canCreateSecurityGroups
                ? {
                    render: (
                      <SidebarMenuAction
                        render={<Link href={orgPath("security-groups/new")} />}
                      >
                        <IconPlus className="text-sidebar-foreground" />
                        <span className="sr-only">Create Security Group</span>
                      </SidebarMenuAction>
                    ),
                  }
                : undefined,
              href: orgPath("security-groups"),
              icon: IconShield,
              isActive: pathname.startsWith(orgPath("security-groups")),
              label: "Security groups",
            },
          ]
        : []),
      ...(canUseApiKeys
        ? [
            {
              href: orgPath("api-keys"),
              icon: IconApiApp,
              isActive: pathname.startsWith(orgPath("api-keys")),
              label: "API keys",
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
                  label: "Roles",
                },
                {
                  href: orgPath("members/invitations"),
                  icon: IconMail,
                  isActive: pathname.startsWith(orgPath("members/invitations")),
                  label: "Invitations",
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
    settings: canEditOrg
      ? [
          {
            href: orgPath("settings"),
            icon: IconSettings2,
            isActive: pathname.startsWith(orgPath("settings")),
            label: "General Settings",
          },
        ]
      : [],
  }

  return (
    <Sidebar
      className="**:data-[slot=sidebar-inner]:bg-transparent"
      collapsible="icon"
      variant="inset"
    >
      <SidebarHeader className="pb-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="gap-3 bg-transparent! px-2 group-data-[collapsible=icon]:p-0!"
              render={<Link href={orgPath()} />}
              size="lg"
              tooltip={APP_NAME}
            >
              {/* TODO: get proper square logo */}
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black shadow-sm [&_svg]:size-8!">
                <Icons.logo />
              </span>
              <span className="flex flex-col items-start">
                <span className="font-heading truncate text-base leading-tight font-semibold">
                  {APP_NAME}
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  Client Area
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
        <OrgSwitcher org={org} />
        <MainNav
          className={NAV_CLASSES}
          items={NAV_ITEMS.main}
          title="Organization"
        />
        {NAV_ITEMS.settings.length > 0 && (
          <MainNav
            className={NAV_CLASSES}
            items={NAV_ITEMS.settings}
            title="Settings"
          />
        )}
      </SidebarContent>
      <SidebarFooter className="px-0">
        <FooterNav
          className={NAV_CLASSES}
          items={NAV_ITEMS.footer}
          title="Resources"
        />
      </SidebarFooter>
    </Sidebar>
  )
}
