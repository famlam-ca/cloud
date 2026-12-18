import type { Metadata } from "next"

import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { HydrateClient, api } from "@/lib/api/server"
import { CreateInstanceForm } from "@/modules/instances/ui/create/create-instance-form"
import { requireSession } from "@/server/auth/utils"
import { requireAllOrgPermissions } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Create a new virtual machine",
  title: "Create Instance",
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/instances/create">) {
  const { slug } = await params

  await requireSession()

  await requireAllOrgPermissions(["instance:create", "sshKey:read"])

  await Promise.all([
    api.access.forOrg.prefetch(),
    api.instance.list.prefetchInfinite({ limit: DEFAULT_PAGE_SIZE }),
    api.sshKey.list.prefetch(),
    api.operatingSystem.category.list.prefetch(),
    api.operatingSystem.list.prefetch(),
    api.resourcePlan.list.prefetch(),
  ])

  return (
    <HydrateClient>
      <CreateInstanceForm slug={slug} />
    </HydrateClient>
  )
}
