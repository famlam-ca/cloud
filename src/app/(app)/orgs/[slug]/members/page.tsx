import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { MembersView } from "@/modules/members/ui/members-view"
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
  ])

  return (
    <HydrateClient>
      <MembersView />
    </HydrateClient>
  )
}
