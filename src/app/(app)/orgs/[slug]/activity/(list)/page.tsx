import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  activityLogInput,
  parseActivityLogParams,
} from "@/modules/activity/helpers/log"
import { ActivityLog } from "@/modules/activity/ui/log/activity-log"
import { requireSession } from "@/server/auth/utils"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "What happened in your organization",
  title: "Activity",
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/orgs/[slug]/activity">) {
  const session = await requireSession()
  await requireOrgPermission("activity:read")

  const [{ slug }, activityParams] = await Promise.all([
    params,
    searchParams.then(parseActivityLogParams),
  ])

  await Promise.all([
    api.activity.listPage.prefetch(activityLogInput(activityParams)),
    api.access.forOrg.prefetch(),
  ])

  return (
    <HydrateClient>
      <ActivityLog
        currentUserId={session.user.id}
        params={activityParams}
        slug={slug}
      />
    </HydrateClient>
  )
}
