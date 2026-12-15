"use client"

import {
  IconBrandUbuntu,
  IconCategory,
  IconDatabase,
  IconServerCog,
  IconVersions,
} from "@tabler/icons-react"

import { api } from "@/lib/api/client"

import { AdminSectionNav } from "../shared/section-nav"

export function TemplatesNav() {
  const { data: templates } = api.admin.template.list.useQuery()
  const { data: releases } = api.admin.template.release.list.useQuery()
  const { data: families } = api.admin.template.family.list.useQuery()
  const { data: categories } = api.admin.template.category.list.useQuery()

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
          icon: IconVersions,
          label: "Releases",
        },
        {
          count: families?.length,
          href: "/admin/templates/families",
          icon: IconBrandUbuntu,
          label: "Families",
        },
        {
          count: categories?.length,
          href: "/admin/templates/categories",
          icon: IconCategory,
          label: "Categories",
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
