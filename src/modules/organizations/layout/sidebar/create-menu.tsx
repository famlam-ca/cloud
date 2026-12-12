"use client"

import type { Icon as TablerIcon } from "@tabler/icons-react"
import { IconPlus } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

export interface CreateMenuItem {
  description: string
  href: Route
  icon: TablerIcon
  label: string
}

export function CreateMenu({ items }: { items: CreateMenuItem[] }) {
  const { isMobile, setOpenMobile } = useSidebar()

  if (items.length === 0) return null

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton
                    className="border-foreground/15 text-muted-foreground hover:border-primary/40 hover:text-foreground active:text-foreground data-popup-open:border-primary/40 data-popup-open:bg-foreground/5 data-popup-open:text-foreground rounded-lg border border-dashed bg-transparent transition-[color,background-color,border-color,width,height,padding] hover:bg-foreground/5 active:bg-foreground/5 [&>svg]:text-primary"
                    tooltip="Create"
                  />
                }
              >
                <IconPlus />
                <span>Create</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-(--anchor-width) md:w-64"
                side={isMobile ? "bottom" : "right"}
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-medium tracking-normal normal-case">
                    Create new
                  </DropdownMenuLabel>
                  {items.map((item) => {
                    const Icon = item.icon
                    return (
                      <DropdownMenuItem
                        className="tracking-normal normal-case"
                        key={item.href}
                        onClick={() => {
                          if (isMobile) setOpenMobile(false)
                        }}
                        render={<Link href={item.href} />}
                      >
                        <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg">
                          <Icon className="size-4" />
                        </span>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm">{item.label}</span>
                          <span className="text-muted-foreground truncate text-xs font-normal">
                            {item.description}
                          </span>
                        </span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
