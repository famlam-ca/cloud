import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { ApiKeysView } from "@/modules/api-keys/ui/api-keys-view"
import { requireAnyOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Manage API keys for this organization",
  title: "API Keys",
}

export default async function Page() {
  await requireAnyOrgPermission(["apiKey:read", "apiKey:create"])

  await Promise.all([api.access.forOrg.prefetch(), api.apiKey.list.prefetch()])

  return (
    <HydrateClient>
      <ApiKeysView />
    </HydrateClient>
  )
}
