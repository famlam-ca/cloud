import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { SshKeysList } from "@/modules/ssh-keys/ui/ssh-key-list/list"
import { requireOrgPermission } from "@/server/permissions/require"

export const metadata: Metadata = {
  description: "Manage your SSH keys",
  title: "SSH Keys",
}

export default async function Page({
  searchParams,
}: PageProps<"/orgs/[slug]/ssh-keys">) {
  await requireOrgPermission("sshKey:read")

  const { new: newParamValue } = await searchParams
  const newParam = typeof newParamValue === "string" ? newParamValue : undefined

  await Promise.all([api.access.forOrg.prefetch(), api.sshKey.list.prefetch()])

  return (
    <HydrateClient>
      <SshKeysList new={newParam} />
    </HydrateClient>
  )
}
