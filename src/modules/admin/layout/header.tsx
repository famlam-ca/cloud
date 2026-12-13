"use client"

import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as React from "react"

import { ThemeToggle } from "@/components/theme-toggle"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

const SEGMENT_LABELS: Record<string, string> = {
  activity: "Activity",
  allocations: "IP Allocations",
  "api-keys": "API Keys",
  drift: "Drift",
  environment: "Environment",
  firewalls: "Firewalls",
  infra: "Infrastructure",
  instances: "Instances",
  leases: "DHCP Leases",
  networks: "Networks",
  notifications: "Notifications",
  orgs: "Organizations",
  plans: "Resource Plans",
  proxmox: "In Proxmox",
  queues: "Queues",
  reconcile: "Reconcile",
  releases: "Releases",
  schedules: "Schedules",
  "security-groups": "Security Groups",
  settings: "Platform Settings",
  "ssh-keys": "SSH Keys",
  templates: "Templates",
  users: "Users",
}

function labelFor(segment: string) {
  return SEGMENT_LABELS[segment] ?? "Details"
}

export function AdminHeader() {
  const pathname = usePathname()
  const segments = pathname.split("/").filter(Boolean).slice(1)

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-card px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator className="my-4 mr-2" orientation="vertical" />
      <Breadcrumb className="flex-1">
        <BreadcrumbList>
          <BreadcrumbItem>
            {segments.length === 0 ? (
              <BreadcrumbPage>Dashboard</BreadcrumbPage>
            ) : (
              <BreadcrumbLink render={<Link href="/admin" />}>
                Admin
              </BreadcrumbLink>
            )}
          </BreadcrumbItem>
          {segments.map((segment, index) => {
            const href = `/admin/${segments.slice(0, index + 1).join("/")}`
            const isLast = index === segments.length - 1
            return (
              <React.Fragment key={href}>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  {isLast ? (
                    <BreadcrumbPage>{labelFor(segment)}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink render={<Link href={href as Route} />}>
                      {labelFor(segment)}
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            )
          })}
        </BreadcrumbList>
      </Breadcrumb>
      <ThemeToggle />
    </header>
  )
}
