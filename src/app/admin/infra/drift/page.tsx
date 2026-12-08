import type { Metadata } from "next"

import { Drift } from "@/modules/admin/ui/infra/drift"

export const metadata: Metadata = {
  title: "Drift",
}

export default function Page() {
  return <Drift />
}
