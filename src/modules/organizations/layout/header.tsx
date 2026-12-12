"use client"

import type { Organization } from "better-auth/plugins"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as React from "react"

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
import { UserMenu } from "@/components/user-menu"
import { useHydrated } from "@/hooks/use-hydrated"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { NotificationBell } from "@/modules/notifications/ui/bell"
import type { Session } from "@/server/auth/utils"

const SEGMENT_LABELS: Record<string, string> = {
  access: "Access",
  account: "Account",
  activity: "Activity",
  "api-keys": "API keys",
  create: "New instance",
  firewall: "Firewall",
  instances: "Instances",
  invitations: "Invitations",
  members: "Members",
  new: "New security group",
  roles: "Roles",
  "security-groups": "Security groups",
  settings: "Settings",
  "ssh-keys": "SSH keys",
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Shows the instance's hostname once the page has hydrated. Querying during
 * the first render would create the `instance.get` cache entry before the
 * instance layout's `HydrateClient` runs; React Query then hydrates that
 * entry in an effect, so the page would render without its instance.
 */
function InstanceCrumb({ id }: { id: string }) {
  const isHydrated = useHydrated()
  return isHydrated ? <InstanceHostname id={id} /> : "Instance"
}

function InstanceHostname({ id }: { id: string }) {
  const { data } = api.instance.get.useQuery({ id }, { retry: false })
  return data?.hostname ?? "Instance"
}

function SecurityGroupCrumb({ id }: { id: string }) {
  const isHydrated = useHydrated()
  return isHydrated ? <SecurityGroupName id={id} /> : "Security group"
}

function SecurityGroupName({ id }: { id: string }) {
  const { data } = api.securityGroup.get.useQuery({ id }, { retry: false })
  return data?.name ?? "Security group"
}

interface Crumb {
  href: Route
  label: React.ReactNode
}

function useCrumbs(org: Pick<Organization, "name" | "slug">): Crumb[] {
  const pathname = usePathname()
  const root = organizationPath(org.slug)

  if (pathname.startsWith("/u/")) {
    const [, , page] = pathname.split("/")
    return [
      { href: "/u" as Route, label: "You" },
      ...(page
        ? [{ href: pathname as Route, label: SEGMENT_LABELS[page] ?? page }]
        : []),
    ]
  }

  const crumbs: Crumb[] = [{ href: root, label: org.name }]
  if (!pathname.startsWith(root)) return crumbs

  const segments = pathname.slice(root.length).split("/").filter(Boolean)
  segments.forEach((segment, index) => {
    const href = organizationPath(
      org.slug,
      segments.slice(0, index + 1).join("/"),
    )
    const parent = segments[index - 1]
    const isId = UUID_PATTERN.test(segment)

    crumbs.push({
      href,
      label:
        isId && parent === "instances" ? (
          <InstanceCrumb id={segment} />
        ) : isId && parent === "security-groups" ? (
          <SecurityGroupCrumb id={segment} />
        ) : (
          (SEGMENT_LABELS[segment] ?? "Details")
        ),
    })
  })

  return crumbs
}

interface DashboardHeaderProps {
  org: Pick<Organization, "name" | "slug">
  session: Session
}

export function DashboardHeader({ org, session }: DashboardHeaderProps) {
  const crumbs = useCrumbs(org)

  return (
    <header className="sticky top-0 -mt-2 z-20 flex h-(--header-height) shrink-0 items-center gap-2 px-4 backdrop-blur-md md:px-6 2xl:px-8">
      <SidebarTrigger className="-ml-2" />
      <Separator className="mr-1 my-4 max-sm:hidden" orientation="vertical" />
      <Breadcrumb className="flex-1">
        <BreadcrumbList className="flex-wrap">
          {/* TODO: on mobile replace org name with home icon */}
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1
            return (
              <React.Fragment key={index}>
                {index > 0 && <BreadcrumbSeparator />}
                <BreadcrumbItem>
                  {isLast ? (
                    <BreadcrumbPage className="truncate font-medium">
                      {crumb.label}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink
                      className="truncate"
                      render={<Link href={crumb.href} />}
                    >
                      {crumb.label}
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            )
          })}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex items-center gap-1.5">
        <NotificationBell />
        <UserMenu user={session.user} />
      </div>
    </header>
  )
}
