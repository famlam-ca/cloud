"use client"

import {
  IconArrowsDiff,
  IconCalendarRepeat,
  IconListDetails,
  IconServerCog,
} from "@tabler/icons-react"

import { api } from "@/lib/api/client"

import { AdminSectionNav } from "../shared/section-nav"

export function InfraNav() {
  const { data: queues } = api.admin.infra.queues.useQuery(undefined, {
    refetchInterval: 15_000,
  })
  const failed = queues?.reduce((n, q) => n + (q.counts.failed ?? 0), 0)

  return (
    <AdminSectionNav
      tabs={[
        { href: "/admin/infra", icon: IconServerCog, label: "Overview" },
        {
          count: failed,
          href: "/admin/infra/queues",
          icon: IconListDetails,
          label: "Queues",
        },
        {
          href: "/admin/infra/schedules",
          icon: IconCalendarRepeat,
          label: "Schedules",
        },
        { href: "/admin/infra/drift", icon: IconArrowsDiff, label: "Drift" },
      ]}
    />
  )
}
