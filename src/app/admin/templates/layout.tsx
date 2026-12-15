import { HydrateClient, api } from "@/lib/api/server"
import { AdminPage, AdminPageHeader } from "@/modules/admin/layout/page-header"
import { NewTemplateButton } from "@/modules/admin/ui/catalog/template-list"
import { TemplatesNav } from "@/modules/admin/ui/catalog/templates-nav"

export default async function Layout({
  children,
}: LayoutProps<"/admin/templates">) {
  await Promise.all([
    api.admin.template.list.prefetch(),
    api.admin.template.release.list.prefetch(),
    api.admin.template.family.list.prefetch(),
    api.admin.template.category.list.prefetch(),
  ])

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            actions={<NewTemplateButton />}
            description="Operating system templates members can deploy, the releases, families and categories they belong to, and what's sitting in Proxmox."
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
