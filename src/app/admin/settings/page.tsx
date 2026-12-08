import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { PlatformSettings } from "@/modules/admin/ui/settings/platform-settings"

export const metadata: Metadata = {
  title: "Platform Settings",
}

export default async function Page() {
  await api.admin.settings.list.prefetch()

  return (
    <HydrateClient>
      <PlatformSettings />
    </HydrateClient>
  )
}
