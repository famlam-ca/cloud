import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { NetworksNav } from "@/modules/admin/ui/networking/networks-nav"

export default async function Layout({
  children,
}: LayoutProps<"/admin/networks">) {
  await api.admin.network.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Tenant networks and what Kea DHCP on OPNsense currently hands out."
            title="Networks"
          >
            <NetworksNav />
          </AdminPageHeader>
        }
      >
        {children}
      </AdminPage>
    </HydrateClient>
  )
}
