import { AdminPage, AdminPageHeader } from "@/modules/admin/layout/page-header"
import { InfraNav } from "@/modules/admin/ui/infra/infra-nav"

export default function Layout({ children }: LayoutProps<"/admin/infra">) {
  // Everything here reads Proxmox, OPNsense or Redis live, so nothing is
  // prefetched: an outage shows an error card instead of failing the page.

  return (
    <AdminPage
      header={
        <AdminPageHeader
          description="The Proxmox node, background queues, schedules, and anything that drifted out of sync."
          title="Infrastructure"
        >
          <InfraNav />
        </AdminPageHeader>
      }
    >
      {children}
    </AdminPage>
  )
}
