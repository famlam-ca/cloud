import type { Metadata } from "next"

import { DhcpLeases } from "@/modules/admin/ui/networking/dhcp-leases"

export const metadata: Metadata = {
  title: "DHCP Leases",
}

export default function Page() {
  return <DhcpLeases />
}
