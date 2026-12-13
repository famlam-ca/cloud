"use client"

import { IconServer2, IconShield } from "@tabler/icons-react"

import { api } from "@/lib/api/client"

import { AdminSectionNav } from "../shared/section-nav"

export function FirewallsNav() {
  const { data: counts } = api.admin.overview.counts.useQuery(undefined, {
    refetchOnWindowFocus: false,
  })

  return (
    <AdminSectionNav
      tabs={[
        {
          count: counts?.instances,
          href: "/admin/firewalls",
          icon: IconServer2,
          label: "Instances",
        },
        {
          count: counts?.securityGroups,
          href: "/admin/firewalls/security-groups",
          icon: IconShield,
          label: "Security groups",
        },
      ]}
    />
  )
}
