import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { Card, CardContent } from "@/components/ui/card"
import { HydrateClient, api } from "@/lib/api/server"
import { InstanceFirewallConfigurator } from "@/modules/instances/ui/firewall/configurator"
import { AttachedSecurityGroups } from "@/modules/security-groups/ui/attachments/attached-security-groups"
import { requireSession } from "@/server/auth/utils"
import {
  getInstanceOrNotFound,
  requireInstancePermission,
} from "@/server/permissions/require"

export async function generateMetadata({
  params,
}: PageProps<"/orgs/[slug]/instances/[id]/firewall">): Promise<Metadata> {
  await requireSession()
  const { id: instanceId } = await params
  const instance = await getInstanceOrNotFound(instanceId)
  return {
    title: `${instance.hostname} Firewall`,
  }
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/instances/[id]/firewall">) {
  const { id: instanceId, slug } = await params

  if (!instanceId) return redirect("/404")

  await requireInstancePermission(instanceId, "firewall:read")

  await Promise.all([
    api.access.forInstance.prefetch({ instanceId }),
    api.access.forOrg.prefetch(),
    api.firewallRule.list.prefetch({ instanceId }),
    api.instance.firewallStatus.prefetch({ instanceId }),
    api.securityGroupAttachment.listForInstance.prefetch({ instanceId }),
  ])

  return (
    <HydrateClient>
      <div className="flex flex-col gap-6">
        <Card>
          <CardContent>
            <InstanceFirewallConfigurator instanceId={instanceId} />
          </CardContent>
        </Card>
        <AttachedSecurityGroups instanceId={instanceId} slug={slug} />
      </div>
    </HydrateClient>
  )
}
