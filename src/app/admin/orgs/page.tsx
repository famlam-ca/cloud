import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { AdminOrgList } from "@/modules/admin/ui/tenancy/org-list"

export const metadata: Metadata = {
  title: "Organizations",
}

export default async function Page() {
  await api.admin.organization.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Every organization, who owns it and what it runs."
            title="Organizations"
          />
        }
      >
        <AdminOrgList />
      </AdminPage>
    </HydrateClient>
  )
}
