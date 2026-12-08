import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { AdminApiKeyList } from "@/modules/admin/ui/tenancy/api-key-list"

export const metadata: Metadata = {
  title: "API Keys",
}

export default async function Page() {
  await api.admin.apiKey.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Organization API keys, who made them, and whether they still work."
            title="API Keys"
          />
        }
      >
        <AdminApiKeyList />
      </AdminPage>
    </HydrateClient>
  )
}
