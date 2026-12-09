import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { AccountOverview } from "@/modules/account/ui/account-overview"

export const metadata: Metadata = {
  description: "Your profile and organization memberships",
  title: "Account",
}

export default async function Page() {
  await api.account.me.prefetch()

  return (
    <HydrateClient>
      <AccountOverview />
    </HydrateClient>
  )
}
