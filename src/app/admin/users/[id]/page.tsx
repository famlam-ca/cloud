import { TRPCError } from "@trpc/server"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminUserDetail } from "@/modules/admin/ui/tenancy/user-detail"
import { requireAdminSession } from "@/server/auth/utils"

async function load(id: string) {
  try {
    return await api.admin.user.get({ id })
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound()
    throw error
  }
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/users/[id]">): Promise<Metadata> {
  const { id } = await params
  const user = await load(id)
  return { title: user.name }
}

export default async function Page({ params }: PageProps<"/admin/users/[id]">) {
  const session = await requireAdminSession()
  const { id } = await params
  await load(id)
  await api.admin.user.get.prefetch({ id })

  return (
    <HydrateClient>
      <AdminUserDetail currentUserId={session.user.id} id={id} />
    </HydrateClient>
  )
}
