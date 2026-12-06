"use client"

import {
  IconCirclePlus,
  IconDeviceLaptop,
  IconLogout,
  IconMoon,
  IconSettings,
  IconShield,
  IconSun,
  IconSunMoon,
  IconUser,
  IconUsers,
} from "@tabler/icons-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { usePathname } from "next/navigation"

import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { initials } from "@/helpers/initials"
import { authClient } from "@/lib/auth/client"
import type { User } from "@/server/auth/utils"

const THEME_TOGGLE_ITEMS = [
  { icon: IconSun, label: "Light", value: "light" },
  { icon: IconMoon, label: "Dark", value: "dark" },
  { icon: IconDeviceLaptop, label: "System", value: "system" },
]

export function UserMenuContent({ user }: { user: User }) {
  const pathname = usePathname()
  const { setTheme, theme } = useTheme()

  async function handleSignOut() {
    await authClient.signOut()
  }

  const isAdminRoute = pathname.startsWith("/admin")

  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex items-center gap-4 px-4 py-2.5 font-normal">
          <div className="relative">
            <Avatar size="lg">
              <AvatarImage alt={user.name} src={user.image || ""} />
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
              <AvatarBadge className="bg-green-600" />
            </Avatar>
          </div>
          <div className="flex flex-1 flex-col items-start">
            <span className="text-foreground text-lg font-semibold">
              {user.name}
            </span>
            <span className="text-muted-foreground text-base">
              {user.email}
            </span>
          </div>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href="/u/account" />}>
          <IconUser />
          <span>Account</span>
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/u/settings" />}>
          <IconSettings />
          <span>Settings</span>
        </DropdownMenuItem>
        <div className="flex items-center justify-between gap-2 px-3 py-2 select-none">
          <div className="flex flex-1 items-center gap-2">
            <IconSunMoon className="size-4" />
            <span>Theme</span>
          </div>
          <ToggleGroup className="bg-primary/10 overflow-hidden p-0.5">
            {THEME_TOGGLE_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <ToggleGroupItem
                  aria-label={`Toggle ${item.label}`}
                  className="relative inline-flex size-6 min-w-6 cursor-pointer items-center justify-center px-0! whitespace-nowrap outline-none hover:bg-transparent focus-visible:ring-[3px] data-pressed:bg-transparent! [&_svg]:pointer-events-none [&_svg]:shrink-0"
                  data-pressed={item.value === theme}
                  key={item.value}
                  onClick={() => setTheme(item.value)}
                  value={item.value}
                >
                  <div
                    className="text-foreground **:data-[slot=active-toggle-group-item]:bg-background flex h-full w-full items-center justify-center **:data-[slot=active-toggle-group-item]:rounded-none"
                    data-slot="toggle-group-item-motion"
                  >
                    <span className="z-1">
                      <Icon className="text-primary size-3.5" />
                    </span>
                    <span
                      className="absolute inset-0 z-0"
                      data-slot="active-toggle-group-item"
                      style={{ opacity: item.value === theme ? 1 : 0 }}
                    />
                  </div>
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
        </div>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href="/" />}>
          <IconUsers />
          <span>Organization</span>
        </DropdownMenuItem>
        <DropdownMenuItem>
          <IconCirclePlus />
          <span>Add member</span>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      {user.role === "admin" && (
        <>
          <DropdownMenuGroup>
            <DropdownMenuItem
              render={<Link href={isAdminRoute ? "/" : "/admin"} />}
            >
              <IconShield />
              <span>{isAdminRoute && "Exit "}Admin</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuGroup>
        <DropdownMenuItem
          className="text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive"
          onClick={handleSignOut}
        >
          <IconLogout />
          <span>Sign Out</span>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  )
}

export function UserMenu({ user }: { user: User }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex items-center justify-center gap-2">
        <Avatar>
          <AvatarImage alt={user.name} src={user.image || ""} />
          <AvatarFallback>{user.name.at(0)?.toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="hidden flex-col items-start gap-0.5 sm:flex">
          <span className="text-sm font-medium">{user.name}</span>
          <span className="text-primary-foreground/80 text-xs capitalize">
            {user.role}
          </span>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80" side="bottom">
        <UserMenuContent user={user} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
