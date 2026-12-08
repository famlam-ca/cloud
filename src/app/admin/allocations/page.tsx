import type { Metadata } from "next"

import { AdminAllocationList } from "@/modules/admin/ui/networking/allocation-list"

export const metadata: Metadata = {
  title: "IP Allocations",
}

export default function Page() {
  return <AdminAllocationList />
}
