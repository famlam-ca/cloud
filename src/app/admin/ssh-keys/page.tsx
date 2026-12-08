import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { AdminSSHKeyList } from "@/modules/admin/ui/tenancy/ssh-key-list"

export const metadata: Metadata = {
  title: "SSH Keys",
}

export default async function Page() {
  await api.admin.sshKey.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Public keys across every organization and the instances they were attached to."
            title="SSH Keys"
          />
        }
      >
        <AdminSSHKeyList />
      </AdminPage>
    </HydrateClient>
  )
}
