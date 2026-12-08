import type { Metadata } from "next"

import { Schedules } from "@/modules/admin/ui/infra/schedules"

export const metadata: Metadata = {
  title: "Schedules",
}

export default function Page() {
  return <Schedules />
}
