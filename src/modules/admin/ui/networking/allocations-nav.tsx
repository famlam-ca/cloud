"use client"

import { IconArrowsDiff, IconNetwork } from "@tabler/icons-react"

import { api } from "@/lib/api/client"

import { AdminSectionNav } from "../shared/section-nav"

export function AllocationsNav() {
  const { data } = api.admin.allocation.list.useQuery()

  return (
    <AdminSectionNav
      tabs={[
        {
          count: data?.length,
          href: "/admin/allocations",
          icon: IconNetwork,
          label: "Allocations",
        },
        {
          count: data?.filter((a) => a.orphaned).length,
          href: "/admin/allocations/reconcile",
          icon: IconArrowsDiff,
          label: "Reconcile",
        },
      ]}
    />
  )
}
