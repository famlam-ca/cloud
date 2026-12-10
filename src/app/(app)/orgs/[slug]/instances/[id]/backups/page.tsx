import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { HydrateClient, api } from "@/lib/api/server"
import { InstanceBackups } from "@/modules/instances/ui/backups"
import { requireSession } from "@/server/auth/utils"
import {
  getInstanceOrNotFound,
  requireInstancePermission,
} from "@/server/permissions/require"

export async function generateMetadata({
  params,
}: PageProps<"/orgs/[slug]/instances/[id]/backups">): Promise<Metadata> {
  await requireSession()
  const { id: instanceId } = await params
  const instance = await getInstanceOrNotFound(instanceId)
  return {
    title: `${instance.hostname} Backups`,
  }
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/instances/[id]/backups">) {
  const { id: instanceId } = await params

  if (!instanceId) return redirect("/404")

  await requireInstancePermission(instanceId, "instance:backup")

  await Promise.all([
    api.instanceBackup.overview.prefetch({ instanceId }),
    api.instanceBackup.list.prefetch({ instanceId }),
  ])

  return (
    <HydrateClient>
      <InstanceBackups instanceId={instanceId} />
    </HydrateClient>
  )
}
