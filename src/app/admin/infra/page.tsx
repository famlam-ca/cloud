import type { Metadata } from "next"

import { NodeOverview } from "@/modules/admin/ui/infra/node-overview"

export const metadata: Metadata = { title: "Infrastructure" }

export default function Page() {
  return <NodeOverview />
}
