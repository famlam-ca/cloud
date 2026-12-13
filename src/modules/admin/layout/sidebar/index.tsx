"use client"

import {
  IconActivity,
  IconAdjustmentsHorizontal,
  IconApi,
  IconBell,
  IconBox,
  IconChevronDown,
  IconCloudComputing,
  IconDatabase,
  IconKey,
  IconLayoutDashboard,
  IconLogout2,
  IconNetwork,
  IconServer2,
  IconSitemap,
  IconUsers,
  IconUsersGroup,
  IconWall,
} from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Icons } from "@/components/icons"
import { MainNav } from "@/components/sidebar/main-nav"
import type { NavItem } from "@/components/sidebar/types"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { UserMenuContent } from "@/components/user-menu"
import { api } from "@/lib/api/client"
import type { User } from "@/server/auth/utils"

function UserInfo({ user }: { user: User }) {
  return (
    <>
      <Avatar className="size-8">
        <AvatarImage alt={user.name} src={user.image || ""} />
        <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
      </Avatar>
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{user.name}</span>
        <span className="truncate text-xs">{user.email}</span>
      </div>
    </>
  )
}

function UserNav({ user }: { user: User }) {
  const { isMobile } = useSidebar()

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
                size="lg"
              />
            }
          >
            <UserInfo user={user} />
            <IconChevronDown className="size-4 shrink-0 transition-transform duration-200 group-data-popup-open/menu-button:rotate-180" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-(--anchor-width) min-w-80"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <UserMenuContent user={user} />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

type NavItems = {
  compute: NavItem[]
  networking: NavItem[]
  operations: NavItem[]
  platform: NavItem[]
  tenancy: NavItem[]
}

type CountKey =
  | "allocations"
  | "apiKeys"
  | "instances"
  | "notifications"
  | "orgs"
  | "users"

export function AdminSidebar({ user }: { user: User }) {
  const pathname = usePathname()

  const { data: counts, isPending } = api.admin.overview.counts.useQuery(
    undefined,
    { refetchInterval: 60_000, refetchOnWindowFocus: false },
  )

  function resourceCount(resource: CountKey) {
    if (isPending) {
      return (
        <Skeleton className="tap-1/2! absolute right-2 size-4 -translate-y-1/2! rounded-full" />
      )
    }

    const count = counts?.[resource] ?? 0

    return count > 0 ? (
      <SidebarMenuBadge className="top-1/2! right-2 -translate-y-1/2! rounded-full bg-primary/10">
        {count}
      </SidebarMenuBadge>
    ) : null
  }

  /** Detail pages (/admin/instances/123) keep their section highlighted. */
  function isActive(href: string) {
    return href === "/admin"
      ? pathname === "/admin"
      : pathname === href || pathname.startsWith(`${href}/`)
  }

  const NAV_ITEMS: NavItems = {
    compute: [
      {
        extra: {
          render: resourceCount("instances"),
        },
        href: "/admin/instances",
        icon: IconServer2,
        isActive: isActive("/admin/instances"),
        label: "Instances",
      },
      {
        href: "/admin/plans",
        icon: IconBox,
        isActive: isActive("/admin/plans"),
        label: "Resource Plans",
      },
      {
        href: "/admin/templates",
        icon: IconDatabase,
        isActive: isActive("/admin/templates"),
        label: "Templates",
      },
    ],
    networking: [
      {
        href: "/admin/networks",
        icon: IconSitemap,
        isActive: isActive("/admin/networks"),
        label: "Networks",
      },
      {
        extra: {
          render: resourceCount("allocations"),
        },
        href: "/admin/allocations",
        icon: IconNetwork,
        isActive: isActive("/admin/allocations"),
        label: "IP Allocations",
      },
      {
        href: "/admin/firewalls",
        icon: IconWall,
        isActive: isActive("/admin/firewalls"),
        label: "Firewalls",
      },
    ],
    operations: [
      {
        href: "/admin/activity",
        icon: IconActivity,
        isActive: isActive("/admin/activity"),
        label: "Activity",
      },
      {
        extra: {
          render: resourceCount("notifications"),
        },
        href: "/admin/notifications",
        icon: IconBell,
        isActive: isActive("/admin/notifications"),
        label: "Notifications",
      },
    ],
    platform: [
      {
        href: "/admin",
        icon: IconLayoutDashboard,
        isActive: isActive("/admin"),
        label: "Dashboard",
      },
      {
        href: "/admin/infra",
        icon: IconCloudComputing,
        isActive: isActive("/admin/infra"),
        label: "Infrastructure",
      },
      {
        href: "/admin/settings",
        icon: IconAdjustmentsHorizontal,
        isActive: isActive("/admin/settings"),
        label: "Platform Settings",
      },
    ],
    tenancy: [
      {
        extra: {
          render: resourceCount("users"),
        },
        href: "/admin/users",
        icon: IconUsers,
        isActive: isActive("/admin/users"),
        label: "Users",
      },
      {
        extra: {
          render: resourceCount("orgs"),
        },
        href: "/admin/orgs",
        icon: IconUsersGroup,
        isActive: isActive("/admin/orgs"),
        label: "Organizations",
      },
      {
        href: "/admin/ssh-keys",
        icon: IconKey,
        isActive: isActive("/admin/ssh-keys"),
        label: "SSH Keys",
      },
      {
        extra: {
          render: resourceCount("apiKeys"),
        },
        href: "/admin/api-keys",
        icon: IconApi,
        isActive: isActive("/admin/api-keys"),
        label: "API Keys",
      },
    ],
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center">
            <SidebarMenuButton
              className="gap-3 bg-transparent! px-2 group-data-[collapsible=icon]:p-0!"
              render={<Link href="/" />}
              size="lg"
              tooltip="Exit Admin Area"
            >
              {/* TODO: get proper square logo */}
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black shadow-sm [&_svg]:size-8!">
                <Icons.logo />
              </span>
              <div className="flex flex-col items-start">
                <span className="text-base font-semibold text-nowrap">
                  Back to App
                </span>
                <span className="text-xs font-light text-nowrap">
                  Exit admin area
                </span>
              </div>
              <IconLogout2 className="ml-auto size-5!" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
        <MainNav items={NAV_ITEMS.platform} title="Platform" />
        <MainNav items={NAV_ITEMS.compute} title="Compute" />
        <MainNav items={NAV_ITEMS.networking} title="Networking" />
        <MainNav items={NAV_ITEMS.tenancy} title="Tenancy" />
        <MainNav items={NAV_ITEMS.operations} title="Operations" />
      </SidebarContent>
      <SidebarFooter>
        <UserNav user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}
