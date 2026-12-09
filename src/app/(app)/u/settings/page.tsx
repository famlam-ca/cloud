import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { AccountSettings } from "@/modules/account/ui/account-settings"

export const metadata: Metadata = {
  description: "Your preferences for this platform",
  title: "Settings",
}

export default async function Page() {
  await api.account.me.prefetch()

  return (
    <HydrateClient>
      <AccountSettings />
    </HydrateClient>
  )
}
