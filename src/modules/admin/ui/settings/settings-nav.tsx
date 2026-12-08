"use client"

import { IconAdjustmentsHorizontal, IconVariable } from "@tabler/icons-react"

import { AdminSectionNav } from "../shared/section-nav"

export function SettingsNav() {
  return (
    <AdminSectionNav
      tabs={[
        {
          href: "/admin/settings",
          icon: IconAdjustmentsHorizontal,
          label: "General",
        },
        {
          href: "/admin/settings/environment",
          icon: IconVariable,
          label: "Environment",
        },
      ]}
    />
  )
}
