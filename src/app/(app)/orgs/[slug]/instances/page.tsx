import type { Metadata } from "next"

import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { HydrateClient, api } from "@/lib/api/server"
import { InstanceList } from "@/modules/dashboard/ui/instance-list/list"
import { requireSession } from "@/server/auth/utils"
import { requireAnyInstanceAccess } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Manage your instances",
  title: `Instances`,
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/instances">) {
  await requireSession()
  const { slug } = await params

  await requireAnyInstanceAccess()

  await Promise.all([
    api.instance.list.prefetchInfinite({ limit: DEFAULT_PAGE_SIZE }),
    api.access.forOrg.prefetch(),
  ])

  return (
    <HydrateClient>
      <InstanceList slug={slug} />
    </HydrateClient>
  )
}
