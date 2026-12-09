import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { OrgSettings } from "@/modules/organizations/ui/settings/org-settings"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Organization name, logo and deletion",
  title: "Organization settings",
}

export default async function Page() {
  await requireOrgPermission("organization:update")

  const [{ permissions }] = await Promise.all([
    api.access.forOrg(),
    api.organization.get.prefetch(),
    api.organization.resourceSummary.prefetch(),
    api.account.me.prefetch(),
  ])
  const canDelete = permissions.includes("organization:delete")
  if (canDelete) await api.organization.deletionBlockers.prefetch()

  return (
    <HydrateClient>
      <OrgSettings canDelete={canDelete} />
    </HydrateClient>
  )
}
