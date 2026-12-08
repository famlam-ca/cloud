import { TRPCError } from "@trpc/server"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminOrgDetail } from "@/modules/admin/ui/tenancy/org-detail"

async function load(id: string) {
  try {
    return await api.admin.organization.get({ id })
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound()
    throw error
  }
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/orgs/[id]">): Promise<Metadata> {
  const { id } = await params
  const org = await load(id)
  return { title: org.name }
}

export default async function Page({ params }: PageProps<"/admin/orgs/[id]">) {
  const { id } = await params
  await load(id)
  await api.admin.organization.get.prefetch({ id })

  return (
    <HydrateClient>
      <AdminOrgDetail id={id} />
    </HydrateClient>
  )
}
