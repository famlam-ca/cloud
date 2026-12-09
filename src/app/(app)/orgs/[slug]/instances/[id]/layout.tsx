import { redirect } from "next/navigation"

import { PageBody } from "@/components/page-header"
import { HydrateClient, api } from "@/lib/api/server"
import { InstanceDetailsInfo } from "@/modules/instances/ui/details/info"
import { InstanceDetailsTabs } from "@/modules/instances/ui/details/tabs"
import { requireInstancePermission } from "@/server/permissions/require"

export default async function Layout({
  children,
  params,
}: LayoutProps<"/orgs/[slug]/instances/[id]">) {
  const { id: instanceId } = await params

  if (!instanceId) return redirect("/404")

  await requireInstancePermission(instanceId, "instance:read")

  await Promise.all([
    api.instance.get.prefetch({ id: instanceId }),
    api.access.forInstance.prefetch({ instanceId }),
  ])

  return (
    <HydrateClient>
      <PageBody>
        <InstanceDetailsInfo instanceId={instanceId} />
        <InstanceDetailsTabs instanceId={instanceId} />
        {children}
      </PageBody>
    </HydrateClient>
  )
}
