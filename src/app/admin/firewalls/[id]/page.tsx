import { TRPCError } from "@trpc/server"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminInstanceFirewall } from "@/modules/admin/ui/firewalls/instance-firewall-detail"

async function load(id: string) {
  try {
    return await api.admin.firewall.get({ id })
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound()
    throw error
  }
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/firewalls/[id]">): Promise<Metadata> {
  const { id } = await params
  const firewall = await load(id)
  return { title: `${firewall.instance.hostname} firewall` }
}

export default async function Page({
  params,
}: PageProps<"/admin/firewalls/[id]">) {
  const { id } = await params
  await load(id)
  await api.admin.firewall.get.prefetch({ id })

  return (
    <HydrateClient>
      <AdminInstanceFirewall id={id} />
    </HydrateClient>
  )
}
