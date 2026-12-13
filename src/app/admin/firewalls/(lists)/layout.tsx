import { AdminPage, AdminPageHeader } from "@/modules/admin/layout/page-header"
import { FirewallsNav } from "@/modules/admin/ui/firewalls/firewalls-nav"

export default function Layout({ children }: LayoutProps<"/admin/firewalls">) {
  return (
    <AdminPage
      header={
        <AdminPageHeader
          description="What every instance lets in, the security groups organizations share between instances, and whether Proxmox has the latest rules."
          title="Firewalls"
        >
          <FirewallsNav />
        </AdminPageHeader>
      }
    >
      {children}
    </AdminPage>
  )
}
