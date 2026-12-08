import type { Metadata } from "next"

import { AdminReleaseList } from "@/modules/admin/ui/catalog/release-list"

export const metadata: Metadata = {
  title: "Releases",
}

export default function Page() {
  return <AdminReleaseList />
}
