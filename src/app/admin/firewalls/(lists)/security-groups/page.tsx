import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminSecurityGroupList } from "@/modules/admin/ui/firewalls/security-group-list"

export const metadata: Metadata = {
  title: "Security Groups",
}

export default async function Page() {
  await api.admin.securityGroup.list.prefetch()

  return (
    <HydrateClient>
      <AdminSecurityGroupList />
    </HydrateClient>
  )
}
