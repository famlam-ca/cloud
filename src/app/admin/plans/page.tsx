import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPlanList,
  NewPlanButton,
} from "@/modules/admin/ui/catalog/plan-list"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"

export const metadata: Metadata = {
  title: "Resource Plans",
}

export default async function Page() {
  await api.admin.plan.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            actions={<NewPlanButton />}
            description="The sizes members can pick for new instances. Plans that have been used can not be deleted; retire them instead."
            title="Resource Plans"
          />
        }
      >
        <AdminPlanList />
      </AdminPage>
    </HydrateClient>
  )
}
