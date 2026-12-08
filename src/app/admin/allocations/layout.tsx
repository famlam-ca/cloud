import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { AllocationsNav } from "@/modules/admin/ui/networking/allocations-nav"

export default async function Layout({
  children,
}: LayoutProps<"/admin/allocations">) {
  await api.admin.allocation.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            description="Every address handed to an instance, and anything left behind in the database or in Kea."
            title="IP Allocations"
          >
            <AllocationsNav />
          </AdminPageHeader>
        }
      >
        {children}
      </AdminPage>
    </HydrateClient>
  )
}
