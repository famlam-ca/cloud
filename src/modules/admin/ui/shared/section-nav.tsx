"use client"

import type { Icon } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

export type AdminSectionTab = {
  count?: number
  href: string
  icon: Icon
  label: string
}

/**
 * Line tabs that are really links, one per sub-page of an admin section. The
 * longest matching href wins, so `/admin/infra` stays inactive on
 * `/admin/infra/queues`.
 */
export function AdminSectionNav({ tabs }: { tabs: AdminSectionTab[] }) {
  const pathname = usePathname()

  const active =
    tabs
      .filter(
        (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
      )
      .toSorted((a, b) => b.href.length - a.href.length)[0]?.href ??
    tabs[0]?.href

  return (
    <Tabs className="relative w-full" value={active}>
      <ScrollArea>
        <TabsList className="mb-[0.05rem] gap-2 px-0 sm:gap-4" variant="line">
          {tabs.map((tab) => (
            <TabsTrigger
              className="data-active:text-primary data-active:after:bg-primary! dark:data-active:text-primary cursor-pointer gap-2 text-sm sm:text-base"
              key={tab.href}
              nativeButton={false}
              render={<Link href={tab.href as Route} />}
              value={tab.href}
            >
              <tab.icon aria-hidden="true" className="hidden sm:block" />
              {tab.label}
              {tab.count !== undefined && tab.count > 0 ? (
                <Badge className="tabular-nums" variant="secondary">
                  {tab.count}
                </Badge>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      <div className="absolute right-0 bottom-px left-0 border-b-2" />
    </Tabs>
  )
}
