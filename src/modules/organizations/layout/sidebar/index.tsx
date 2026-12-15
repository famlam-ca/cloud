"use client"

import {
  IconActivity,
  IconApi,
  IconApiApp,
  IconKey,
  IconLayoutDashboard,
  IconMail,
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
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { API_MAJOR_VERSION, API_PATH } from "@/constants/api"
import { APP_NAME } from "@/constants/app"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { getBaseUrl } from "@/lib/utils"
import {
  CreateMenu,
  type CreateMenuItem,
} from "@/modules/organizations/layout/sidebar/create-menu"
import { OrgSwitcher } from "@/modules/organizations/layout/sidebar/org-switcher"
import type { PermissionKey } from "@/server/permissions/registry"

/**
 * Restyles the shared `MainNav`/`FooterNav` to match the client area: the
 * sidebar sits on the page background and the active item is a raised card
 * pill, like `PageTabs`. Scoped here so the admin sidebar keeps its look.
 */
const NAV_CLASSES = cn(
  // Group labels read like the section headings on client pages.
  "**:data-[slot=sidebar-group-label]:font-medium **:data-[slot=sidebar-group-label]:tracking-normal **:data-[slot=sidebar-group-label]:text-muted-foreground **:data-[slot=sidebar-group-label]:normal-case",
  // Top-level items.
  "**:data-[slot=sidebar-menu-button]:rounded-lg **:data-[slot=sidebar-menu-button]:text-muted-foreground **:data-[slot=sidebar-menu-button]:transition-[color,background-color,box-shadow,width,height,padding] **:data-[slot=sidebar-menu-button]:not-data-active:hover:bg-foreground/5! **:data-[slot=sidebar-menu-button]:not-data-active:hover:text-foreground!",
  "**:data-[slot=sidebar-menu-button]:data-active:bg-card! **:data-[slot=sidebar-menu-button]:data-active:text-foreground! **:data-[slot=sidebar-menu-button]:data-active:shadow-sm **:data-[slot=sidebar-menu-button]:data-active:ring-1 **:data-[slot=sidebar-menu-button]:data-active:ring-foreground/5 **:data-[slot=sidebar-menu-button]:data-active:[&_svg]:text-primary",
  // Sub-items (e.g. Members > Roles).
  "**:data-[slot=sidebar-menu-sub]:border-foreground/10",
  "**:data-[slot=sidebar-menu-sub-button]:rounded-lg **:data-[slot=sidebar-menu-sub-button]:text-muted-foreground **:data-[slot=sidebar-menu-sub-button]:not-data-active:hover:bg-foreground/5! **:data-[slot=sidebar-menu-sub-button]:not-data-active:hover:text-foreground! **:data-[slot=sidebar-menu-sub-button]:[&>svg]:text-current",
  "**:data-[slot=sidebar-menu-sub-button]:data-active:bg-card! **:data-[slot=sidebar-menu-sub-button]:data-active:font-medium **:data-[slot=sidebar-menu-sub-button]:data-active:text-foreground! **:data-[slot=sidebar-menu-sub-button]:data-active:shadow-sm **:data-[slot=sidebar-menu-sub-button]:data-active:ring-1 **:data-[slot=sidebar-menu-sub-button]:data-active:ring-foreground/5 **:data-[slot=sidebar-menu-sub-button]:data-active:[&>svg]:text-primary",
  // Trailing actions and badges.
  "**:data-[slot=sidebar-menu-action]:text-muted-foreground **:data-[slot=sidebar-menu-action]:hover:bg-foreground/5! **:data-[slot=sidebar-menu-action]:hover:text-foreground!",
  "**:data-[slot=sidebar-menu-badge]:text-muted-foreground",
)

type NavItems = {
  footer: NavItem[]
  infrastructure: NavItem[]
  organization: NavItem[]
  overview: NavItem[]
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

  const navItem = (
    path: string,
    label: string,
    icon: NavItem["icon"],
    extra?: Partial<NavItem>,
  ): NavItem => ({
    href: orgPath(path),
    icon,
    isActive: pathname.startsWith(orgPath(path)),
    label,
    ...extra,
  })

  /**
   * Sidebar rows are places to go. Sub-items are only for real sub-pages
   * (Members > Roles); quick-create shortcuts go in `CREATE_ITEMS`.
   */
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
            <SidebarMenuBadge className="rounded-full bg-foreground/5 px-1.5">
              v{API_MAJOR_VERSION}
            </SidebarMenuBadge>
          ),
        },
        href: `${getBaseUrl()}${API_PATH}`,
        icon: IconApi,
        isActive: false,
        label: "API Docs",
      },
    ],
    infrastructure: [
      ...(canViewInstances
        ? [navItem("instances", "Instances", IconServer2)]
        : []),
      ...(canViewSecurityGroups
        ? [navItem("security-groups", "Security groups", IconShield)]
        : []),
      ...(canViewSshKeys ? [navItem("ssh-keys", "SSH keys", IconKey)] : []),
    ],
    organization: [
      ...(canViewMembers
        ? [
            navItem("members", "Members", IconUsers, {
              subItems: [
                navItem("members/roles", "Roles", IconShieldLock),
                navItem("members/invitations", "Invitations", IconMail),
              ],
            }),
          ]
        : []),
      ...(canUseApiKeys ? [navItem("api-keys", "API keys", IconApiApp)] : []),
      ...(canViewActivity
        ? [navItem("activity", "Activity", IconActivity)]
        : []),
      ...(canEditOrg ? [navItem("settings", "Settings", IconSettings2)] : []),
    ],
    overview: [
      {
        href: orgPath(),
        icon: IconLayoutDashboard,
        isActive: pathname === orgPath(),
        label: "Overview",
      },
    ],
  }

  const CREATE_ITEMS: CreateMenuItem[] = [
    ...(canCreateInstances
      ? [
          {
            description: "Deploy a new virtual machine",
            href: orgPath("instances/create"),
            icon: IconServer2,
            label: "Instance",
          },
        ]
      : []),
    ...(canCreateSecurityGroups
      ? [
          {
            description: "Reusable set of firewall rules",
            href: orgPath("security-groups/new"),
            icon: IconShield,
            label: "Security group",
          },
        ]
      : []),
    ...(canCreateSshKeys
      ? [
          {
            description: "Create a new key pair",
            href: `${orgPath("ssh-keys")}?new=generate` as Route,
            icon: IconSparkles2,
            label: "Generate SSH key",
          },
          {
            description: "Add a public key you already have",
            href: `${orgPath("ssh-keys")}?new=import` as Route,
            icon: IconUpload,
            label: "Import SSH key",
          },
        ]
      : []),
  ]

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
                <span className="truncate font-heading text-base leading-tight font-semibold">
                  {APP_NAME}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  Client area
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
        <OrgSwitcher org={org} />
        <CreateMenu items={CREATE_ITEMS} />
        <MainNav className={NAV_CLASSES} items={NAV_ITEMS.overview} />
        {NAV_ITEMS.infrastructure.length > 0 && (
          <MainNav
            className={NAV_CLASSES}
            items={NAV_ITEMS.infrastructure}
            title="Infrastructure"
          />
        )}
        {NAV_ITEMS.organization.length > 0 && (
          <MainNav
            className={NAV_CLASSES}
            items={NAV_ITEMS.organization}
            title="Organization"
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
