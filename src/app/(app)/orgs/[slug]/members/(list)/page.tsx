import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { MembersList } from "@/modules/members/ui/members-list"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Manage members and what they can access",
  title: "Members",
}

export default async function Page() {
  await requireOrgPermission("access:read")

  await Promise.all([
    api.access.members.prefetch(),
    api.access.roles.prefetch(),
    api.access.forOrg.prefetch(),
  ])

  return (
    <HydrateClient>
      <MembersList />
    </HydrateClient>
  )
}
