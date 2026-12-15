import type { Metadata } from "next"

import { AdminFamilyList } from "@/modules/admin/ui/catalog/family-list"

export const metadata: Metadata = {
  title: "Families",
}

export default function Page() {
  return <AdminFamilyList />
}
