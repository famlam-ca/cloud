import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { AdminUserList } from "@/modules/admin/ui/tenancy/user-list"

export const metadata: Metadata = {
  title: "Users",
}

export default async function Page() {
  await api.admin.user.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Everyone who has signed in, their platform role, and bans."
            title="Users"
          />
        }
      >
        <AdminUserList />
      </AdminPage>
    </HydrateClient>
  )
}
