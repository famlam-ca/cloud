import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { RolesView } from "@/modules/members/ui/roles-view"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Create and edit roles and compare what each one grants",
  title: "Roles",
}

export default async function Page() {
  await requireOrgPermission("access:read")

  await Promise.all([api.access.roles.prefetch(), api.access.forOrg.prefetch()])

  return (
    <HydrateClient>
      <RolesView />
    </HydrateClient>
  )
}
