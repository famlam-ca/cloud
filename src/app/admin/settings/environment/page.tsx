import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { EnvironmentConfig } from "@/modules/admin/ui/settings/environment"

export const metadata: Metadata = {
  title: "Environment",
}

export default async function Page() {
  await api.admin.infra.environment.prefetch()

  return (
    <HydrateClient>
      <EnvironmentConfig />
    </HydrateClient>
  )
}
