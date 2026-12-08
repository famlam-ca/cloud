import type { Metadata } from "next"

import { AdminNetworkList } from "@/modules/admin/ui/networking/network-list"

export const metadata: Metadata = {
  title: "Networks",
}

export default function Page() {
  return <AdminNetworkList />
}
