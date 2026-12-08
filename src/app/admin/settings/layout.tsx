import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { SettingsNav } from "@/modules/admin/ui/settings/settings-nav"

export default function Layout({ children }: LayoutProps<"/admin/settings">) {
  return (
    <AdminPage
      header={
        <AdminPageHeader
          description="Platform-wide behaviour you can change without a redeploy, and the configuration it was deployed with."
          title="Platform Settings"
        >
          <SettingsNav />
        </AdminPageHeader>
      }
    >
      {children}
    </AdminPage>
  )
}
