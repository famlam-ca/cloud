import { IconExternalLink } from "@tabler/icons-react"
import { cn } from "cn"
import Link from "next/link"

import type { NavItem } from "@/components/sidebar/types"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"

export function MainNav({
  className,
  items,
  title,
}: {
  className?: string
  items: NavItem[]
  title?: string
}) {
  const { isMobile, setOpenMobile } = useSidebar()

  return (
    <SidebarGroup className={cn(className)}>
      {title && (
        <SidebarGroupLabel className="px-2 tracking-wider uppercase">
          {title}
        </SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const Icon = item.icon

            const isExternalLink =
              item.href.startsWith("https://") ||
              item.href.startsWith("http://")

            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  isActive={item.isActive}
                  onClick={() => {
                    if (isMobile && !isExternalLink) setOpenMobile(false)
                  }}
                  render={
                    <Link
                      href={item.href}
                      target={isExternalLink ? "_blank" : "_self"}
                    />
                  }
                  tooltip={item.label}
                >
                  <Icon />
                  <span>{item.label}</span>
                </SidebarMenuButton>
                {item.subItems ? (
                  <SidebarMenuSub>
                    {item.subItems.map((subItem) => {
                      const SubIcon = subItem.icon

                      const isSubExternalLink =
                        subItem.href.startsWith("https://") ||
                        subItem.href.startsWith("http://")

                      return (
                        <SidebarMenuSubItem key={subItem.href}>
                          <SidebarMenuSubButton
                            isActive={subItem.isActive}
                            onClick={() => {
                              if (isMobile && !isSubExternalLink)
                                setOpenMobile(false)
                            }}
                            render={
                              <Link
                                href={subItem.href}
                                target={isSubExternalLink ? "_blank" : "_self"}
                              />
                            }
                          >
                            <SubIcon />
                            <span>{subItem.label}</span>
                          </SidebarMenuSubButton>
                          {isSubExternalLink && (
                            <SidebarMenuBadge>
                              <IconExternalLink className="size-3.5!" />
                            </SidebarMenuBadge>
                          )}
                        </SidebarMenuSubItem>
                      )
                    })}
                  </SidebarMenuSub>
                ) : item.extra?.render ? (
                  item.extra.render
                ) : (
                  isExternalLink && (
                    <SidebarMenuBadge>
                      <IconExternalLink className="size-3.5!" />
                    </SidebarMenuBadge>
                  )
                )}
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
