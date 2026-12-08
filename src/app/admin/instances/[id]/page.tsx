import { TRPCError } from "@trpc/server"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminInstanceDetail } from "@/modules/admin/ui/instances/instance-detail"

async function load(id: string) {
  try {
    return await api.admin.instance.get({ id })
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound()
    throw error
  }
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/instances/[id]">): Promise<Metadata> {
  const { id } = await params
  const instance = await load(id)
  return { title: instance.hostname }
}

export default async function Page({
  params,
}: PageProps<"/admin/instances/[id]">) {
  const { id } = await params
  await load(id)
  await api.admin.instance.get.prefetch({ id })

  return (
    <HydrateClient>
      <AdminInstanceDetail id={id} />
    </HydrateClient>
  )
}
