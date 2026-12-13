import { TRPCError } from "@trpc/server"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminSecurityGroupDetail } from "@/modules/admin/ui/firewalls/security-group-detail"

async function load(id: string) {
  try {
    return await api.admin.securityGroup.get({ id })
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound()
    throw error
  }
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/firewalls/security-groups/[id]">): Promise<Metadata> {
  const { id } = await params
  const group = await load(id)
  return { title: group.name }
}

export default async function Page({
  params,
}: PageProps<"/admin/firewalls/security-groups/[id]">) {
  const { id } = await params
  await load(id)
  await api.admin.securityGroup.get.prefetch({ id })

  return (
    <HydrateClient>
      <AdminSecurityGroupDetail id={id} />
    </HydrateClient>
  )
}
