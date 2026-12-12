import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { SecurityGroupDetail } from "@/modules/security-groups/ui/detail"
import { requireSession } from "@/server/auth/utils"
import {
  getSecurityGroupOrNotFound,
  requireOrgPermission,
} from "@/server/permissions/require"

export async function generateMetadata({
  params,
}: PageProps<"/orgs/[slug]/security-groups/[id]">): Promise<Metadata> {
  await requireSession()
  await requireOrgPermission("securityGroup:read")
  const { id } = await params
  const group = await getSecurityGroupOrNotFound(id)
  return { title: `${group.name} · Security groups` }
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/security-groups/[id]">) {
  await requireSession()
  const { id, slug } = await params

  await requireOrgPermission("securityGroup:read")
  // prefetch swallows errors: load the group directly so a foreign or
  // missing id renders the 404 instead of an empty page.
  await getSecurityGroupOrNotFound(id)

  await Promise.all([
    api.access.forOrg.prefetch(),
    api.securityGroup.get.prefetch({ id }),
    api.securityGroup.attachments.prefetch({ id }),
    api.securityGroupRule.list.prefetch({ securityGroupId: id }),
  ])

  return (
    <HydrateClient>
      <SecurityGroupDetail securityGroupId={id} slug={slug} />
    </HydrateClient>
  )
}
