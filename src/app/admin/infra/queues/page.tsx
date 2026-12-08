import type { Metadata } from "next"

import { QueueOverview } from "@/modules/admin/ui/infra/queue-overview"

export const metadata: Metadata = {
  title: "Queues",
}

export default function Page() {
  return <QueueOverview />
}
