import type { Metadata } from "next"

import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import { AdminActivityLog } from "@/modules/admin/ui/operations/activity-log"

export const metadata: Metadata = {
  title: "Activity",
}

export default function Page() {
  return (
    <AdminPage
      header={
        <AdminPageHeader
          description="The activity log across every organization, plus platform-level admin actions."
          title="Activity"
        />
      }
    >
      <AdminActivityLog />
    </AdminPage>
  )
}
