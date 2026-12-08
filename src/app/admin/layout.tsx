import type { Metadata } from "next"

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { APP_NAME } from "@/constants/app"
import { HydrateClient, api } from "@/lib/api/server"
import { AdminHeader } from "@/modules/admin/ui/layout/header"
import { AdminSidebar } from "@/modules/admin/ui/layout/sidebar"
import { requireAdminSession } from "@/server/auth/utils"

export const metadata: Metadata = {
  title: {
    default: "Admin",
    template: `%s · Admin · ${APP_NAME}`,
  },
}

export default async function Layout({ children }: LayoutProps<"/admin">) {
  const session = await requireAdminSession()

  await api.admin.overview.counts.prefetch()

  return (
    <SidebarProvider>
      <div
        className="bg-muted dark:bg-background flex min-h-dvh w-full"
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
          <AdminSidebar user={session.user} />
        </HydrateClient>
        <SidebarInset className="min-w-0 bg-transparent">
          <AdminHeader />
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}
