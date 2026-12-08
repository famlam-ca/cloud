import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { HydrateClient, api } from "@/lib/api/server"
import { NotificationBanner } from "@/modules/notifications/ui/banner"
import { DashboardHeader } from "@/modules/organizations/layout/header"
import { DashboardSidebar } from "@/modules/organizations/layout/sidebar"
import { requireSession } from "@/server/auth/utils"
import { canSeeAnyInstance } from "@/server/permissions/require"

export default async function Layout({ children }: LayoutProps<"/">) {
  const session = await requireSession()
  const [organization, canViewInstances] = await Promise.all([
    api.organization.get(),
    canSeeAnyInstance(),
    api.notification.banner.prefetch(),
    api.access.forOrg.prefetch(),
  ])

  return (
    <SidebarProvider>
      <div
        className="bg-muted before:bg-primary/80 dark:bg-background relative flex min-h-dvh w-full before:fixed before:inset-x-0 before:top-0 before:h-105"
        style={
          {
            "--header-height": "3rem",
            "--sidebar": "var(--card)",
            "--sidebar-width": "17.5rem",
            "--sidebar-width-icon": "3.375rem",
          } as React.CSSProperties
        }
      >
        <HydrateClient>
          <DashboardSidebar
            canViewInstances={canViewInstances}
            org={organization}
          />
        </HydrateClient>
        <SidebarInset className="z-1 bg-transparent px-4 max-md:py-4 md:mt-1! md:pr-2 md:pl-0">
          <HydrateClient>
            <NotificationBanner />
          </HydrateClient>
          <DashboardHeader session={session} />
          <main className="size-full flex-1 pt-6">{children}</main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}
