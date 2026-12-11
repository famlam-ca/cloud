import { cn } from "cn"
import type { Metadata } from "next"
import { cookies } from "next/headers"

import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { HydrateClient, api } from "@/lib/api/server"
import { ActivityCard } from "@/modules/activity/ui/activity"
import {
  RECENT_INSTANCES_INPUT,
  gettingStartedDismissedCookie,
} from "@/modules/organizations/helpers/overview"
import { GettingStarted } from "@/modules/organizations/ui/overview/getting-started"
import { OverviewHelpLinks } from "@/modules/organizations/ui/overview/help-links"
import { OverviewLocations } from "@/modules/organizations/ui/overview/locations"
import { RecentInstances } from "@/modules/organizations/ui/overview/recent-instances"
import { OverviewStatTiles } from "@/modules/organizations/ui/overview/stat-tiles"
import { OverviewWelcome } from "@/modules/organizations/ui/overview/welcome"
import { requireSession } from "@/server/auth/utils"
import { canSeeAnyInstance } from "@/server/permissions/require"

export async function generateMetadata(): Promise<Metadata> {
  const org = await api.organization.get()
  return { title: org.name }
}

export default async function Page({ params }: PageProps<"/orgs/[slug]">) {
  const session = await requireSession()
  const { slug } = await params

  const [org, { permissions }, canViewInstances, cookieStore] =
    await Promise.all([
      api.organization.get(),
      api.access.forOrg(),
      canSeeAnyInstance(),
      cookies(),
    ])
  const gettingStartedDismissed = cookieStore.has(
    gettingStartedDismissedCookie(org.id),
  )
  const canViewActivity = permissions.includes("activity:read")

  await Promise.all([
    api.organization.resourceSummary.prefetch(),
    canViewInstances &&
      api.instance.list.prefetchInfinite(RECENT_INSTANCES_INPUT),
    canViewActivity &&
      api.activity.list.prefetchInfinite({
        limit: DEFAULT_PAGE_SIZE,
        scope: "organization",
      }),
  ])

  return (
    <HydrateClient>
      <div className="flex flex-col gap-6 xl:flex-1">
        <OverviewWelcome
          orgName={org.name}
          slug={slug}
          userName={session.user.name}
        />
        <OverviewStatTiles canViewInstances={canViewInstances} slug={slug} />
        <div className="grid gap-6 xl:flex-1 xl:grid-cols-3 2xl:grid-cols-4">
          <div
            className={cn(
              "flex flex-col gap-6",
              canViewActivity
                ? "xl:col-span-2 2xl:col-span-3"
                : "xl:col-span-3 2xl:col-span-4",
            )}
          >
            {!gettingStartedDismissed && (
              <GettingStarted organizationId={org.id} slug={slug} />
            )}
            <div className="grid gap-6 xl:flex-1 2xl:grid-cols-2">
              {canViewInstances && <RecentInstances slug={slug} />}
              <OverviewLocations />
            </div>
            <OverviewHelpLinks />
          </div>
          {canViewActivity && (
            <div className="xl:relative">
              <div className="xl:absolute xl:inset-0">
                <ActivityCard
                  className="h-128 xl:sticky xl:top-[calc(var(--header-height)+0.5rem)] xl:h-full xl:max-h-[calc(100dvh-var(--header-height)-1rem)] shadow-lg"
                  currentUserId={session.user.id}
                  scope="organization"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </HydrateClient>
  )
}
