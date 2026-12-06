import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { MyInvitations } from "@/modules/invitations/ui/my-invitations"

export const metadata: Metadata = {
  description: "Organizations that invited you",
  title: "My Invitations",
}

export default async function Page() {
  await api.invitation.mine.prefetch()

  return (
    <HydrateClient>
      <MyInvitations />
    </HydrateClient>
  )
}
