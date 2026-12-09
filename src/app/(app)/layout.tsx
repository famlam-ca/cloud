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
        className="bg-muted/60 dark:bg-background relative isolate flex min-h-dvh w-full"
        data-area="client"
        style={
          {
            "--header-height": "3.5rem",
            "--sidebar": "var(--card)",
            "--sidebar-width": "16.5rem",
            "--sidebar-width-icon": "3.375rem",
          } as React.CSSProperties
        }
      >
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(ellipse_80%_100%_at_50%_0%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent_70%)] dark:bg-[radial-gradient(ellipse_80%_100%_at_50%_0%,color-mix(in_oklch,var(--primary)_12%,transparent),transparent_70%)]"
        />
        <HydrateClient>
          <DashboardSidebar
            canViewInstances={canViewInstances}
            org={organization}
          />
        </HydrateClient>
        <SidebarInset className="bg-transparent">
          <DashboardHeader org={organization} session={session} />
          <main className="flex w-full flex-1 flex-col px-4 pt-2 pb-10 md:px-6 2xl:px-8">
            <HydrateClient>
              <NotificationBanner />
            </HydrateClient>
            {children}
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}
