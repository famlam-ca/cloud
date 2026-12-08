"use client"

import { IconPlugConnected, IconSitemap } from "@tabler/icons-react"

import { AdminSectionNav } from "../shared/section-nav"

export function NetworksNav() {
  return (
    <AdminSectionNav
      tabs={[
        { href: "/admin/networks", icon: IconSitemap, label: "Networks" },
        {
          href: "/admin/networks/leases",
          icon: IconPlugConnected,
          label: "DHCP Leases",
        },
      ]}
    />
  )
}
