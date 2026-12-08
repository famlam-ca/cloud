import type { Metadata } from "next"

import { AdminTemplateList } from "@/modules/admin/ui/catalog/template-list"

export const metadata: Metadata = {
  title: "Templates",
}

export default function Page() {
  return <AdminTemplateList />
}
