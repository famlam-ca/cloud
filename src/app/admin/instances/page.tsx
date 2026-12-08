import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminPage, AdminPageHeader } from "@/modules/admin/layout/page-header"
import { AdminInstanceList } from "@/modules/admin/ui/instances/instance-list"

export const metadata: Metadata = {
  title: "Instances",
}

export default async function Page() {
  await api.admin.instance.list.prefetch({ includeDeleted: false })

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Every instance in every organization. Actions here are logged to the owning organization's ctivity."
            title="Instances"
          />
        }
      >
        <AdminInstanceList />
      </AdminPage>
    </HydrateClient>
  )
}
