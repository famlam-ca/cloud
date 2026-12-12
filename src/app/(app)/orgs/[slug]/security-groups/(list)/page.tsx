import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { SecurityGroupList } from "@/modules/security-groups/ui/list"
import { requireSession } from "@/server/auth/utils"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Reusable firewall rules for your instances",
  title: "Security groups",
}

export default async function Page() {
  await requireSession()
  await requireOrgPermission("securityGroup:read")

  await Promise.all([
    api.access.forOrg.prefetch(),
    api.securityGroup.list.prefetch(),
  ])

  return (
    <HydrateClient>
      <SecurityGroupList />
    </HydrateClient>
  )
}
