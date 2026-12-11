import { cn } from "cn"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { HydrateClient, api } from "@/lib/api/server"
import { ActivityCard } from "@/modules/activity/ui/activity"
import { InstanceLocation } from "@/modules/instances/ui/details/location"
import { InstanceOptions } from "@/modules/instances/ui/details/options"
import { InstanceResources } from "@/modules/instances/ui/details/resources"
import { requireSession } from "@/server/auth/utils"
import { getInstanceOrNotFound } from "@/server/permissions/require"

export async function generateMetadata({
  params,
}: PageProps<"/orgs/[slug]/instances/[id]">): Promise<Metadata> {
  await requireSession()
  const { id: instanceId } = await params
  const instance = await getInstanceOrNotFound(instanceId)
  return {
    title: `${instance.hostname} Overview`,
  }
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/instances/[id]">) {
  const { id: instanceId } = await params

  if (!instanceId) return redirect("/404")

  const [session, { permissions }] = await Promise.all([
    requireSession(),
    api.access.forOrg(),
  ])
  const canViewActivity = permissions.includes("activity:read")

  await Promise.all([
    api.instance.get.prefetch({ id: instanceId }),
    canViewActivity &&
      api.activity.list.prefetchInfinite({
        instanceId,
        limit: DEFAULT_PAGE_SIZE,
        scope: "instance",
      }),
  ])

  return (
    <HydrateClient>
      <div className="flex flex-col gap-6">
        <InstanceResources instanceId={instanceId} />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div
            className={cn(
              "flex flex-col gap-6",
              canViewActivity ? "xl:col-span-2" : "xl:col-span-3",
            )}
          >
            <InstanceOptions instanceId={instanceId} />
            <InstanceLocation instanceId={instanceId} />
          </div>
          {canViewActivity && (
            <ActivityCard
              className="h-128 xl:h-auto xl:contain-[size]"
              currentUserId={session.user.id}
              instanceId={instanceId}
              scope="instance"
            />
          )}
        </div>
      </div>
    </HydrateClient>
  )
}
