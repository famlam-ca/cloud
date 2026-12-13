import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import { AdminInstanceFirewallList } from "@/modules/admin/ui/firewalls/instance-firewall-list"

export const metadata: Metadata = {
  title: "Firewalls",
}

export default async function Page() {
  await api.admin.firewall.list.prefetch()

  return (
    <HydrateClient>
      <AdminInstanceFirewallList />
    </HydrateClient>
  )
}
