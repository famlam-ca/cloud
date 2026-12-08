import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminDashboard } from "@/modules/admin/ui/dashboard/dashboard"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"

export const metadata: Metadata = {
  title: "Dashboard",
}

export default async function Page() {
  await Promise.all([
    api.admin.overview.stats.prefetch(),
    api.admin.overview.counts.prefetch(),
  ])

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Everything running on the platform, across every organization."
            title="Dashboard"
          />
        }
      >
        <AdminDashboard />
      </AdminPage>
    </HydrateClient>
  )
}
