import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { PendingInvitations } from "@/modules/invitations/ui/pending-invitations"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Invite existing HHN Cloud members to this organization",
  title: "Invitations",
}

export default async function Page() {
  await requireOrgPermission("access:read")

  await Promise.all([
    api.invitation.list.prefetch(),
    api.access.forOrg.prefetch(),
  ])

  return (
    <HydrateClient>
      <PendingInvitations />
    </HydrateClient>
  )
}
