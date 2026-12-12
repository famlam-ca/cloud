import type { Metadata } from "next"

import { CreateSecurityGroupForm } from "@/modules/security-groups/ui/create/create-form"
import { requireSession } from "@/server/auth/utils"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Create a reusable set of firewall rules",
  title: "New security group",
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/security-groups/new">) {
  await requireSession()
  const { slug } = await params

  await requireOrgPermission("securityGroup:create")

  return <CreateSecurityGroupForm slug={slug} />
}
