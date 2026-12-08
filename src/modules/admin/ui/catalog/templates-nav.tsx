"use client"

import {
  IconBrandUbuntu,
  IconDatabase,
  IconServerCog,
} from "@tabler/icons-react"

import { api } from "@/lib/api/client"

import { AdminSectionNav } from "../shared/section-nav"

export function TemplatesNav() {
  const { data: templates } = api.admin.template.list.useQuery()
  const { data: releases } = api.admin.template.release.list.useQuery()

  return (
    <AdminSectionNav
      tabs={[
        {
          count: templates?.length,
          href: "/admin/templates",
          icon: IconDatabase,
          label: "Templates",
        },
        {
          count: releases?.length,
          href: "/admin/templates/releases",
          icon: IconBrandUbuntu,
          label: "Releases",
        },
        {
          href: "/admin/templates/proxmox",
          icon: IconServerCog,
          label: "In Proxmox",
        },
      ]}
    />
  )
}
