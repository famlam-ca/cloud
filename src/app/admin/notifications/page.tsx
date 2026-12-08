import type { Metadata } from "next"

import { HydrateClient, api } from "@/lib/api/server"
import {
  AdminPage,
  AdminPageHeader,
} from "@/modules/admin/ui/layout/page-header"
import {
  AdminNotificationList,
  NewNotificationButton,
} from "@/modules/admin/ui/operations/notification-list"

export const metadata: Metadata = {
  title: "Notifications",
}

export default async function Page() {
  await api.admin.notification.list.prefetch()

  return (
    <HydrateClient>
      <AdminPage
        header={
          <AdminPageHeader
            actions={<NewNotificationButton />}
            description="System announcements in the notification bell. Critical ones also show as a banner."
            title="Notifications"
          />
        }
      >
        <AdminNotificationList />
      </AdminPage>
    </HydrateClient>
  )
}
