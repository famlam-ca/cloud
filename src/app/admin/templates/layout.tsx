import { HydrateClient, api } from "@/lib/api/server"
import { NewTemplateButton } from "@/modules/admin/ui/catalog/template-list"
import { TemplatesNav } from "@/modules/admin/ui/catalog/templates-nav"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"

export default async function Layout({
  children,
}: LayoutProps<"/admin/templates">) {
  await Promise.all([
    api.admin.template.list.prefetch(),
    api.admin.template.release.list.prefetch(),
  ])

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            actions={<NewTemplateButton />}
            description="Operating system templates members can deploy, the releases they belong to, and what's sitting in Proxmox."
            title="Templates"
          >
            <TemplatesNav />
          </AdminPageHeader>
        }
      >
        {children}
      </AdminPage>
    </HydrateClient>
  )
}
