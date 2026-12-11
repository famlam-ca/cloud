"use client"

import { IconAlertTriangleFilled, IconExternalLink } from "@tabler/icons-react"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/client"
import type { Notification } from "@/modules/notifications/schemas/notification"

import { notificationLink } from "./notification-item"

interface NotificationBannerViewProps {
  notification: Pick<Notification, "title" | "body" | "href">
}

function NotificationViewBanner({ notification }: NotificationBannerViewProps) {
  const { body, href, title } = notification

  return (
    <Alert
      className="mt-1 mb-2 bg-card shadow-md has-data-[slot=alert-action]:pr-28"
      variant="destructive"
    >
      <IconAlertTriangleFilled />
      <AlertTitle>{title}</AlertTitle>
      {body && <AlertDescription>{body}</AlertDescription>}
      {href && (
        <AlertAction>
          <Button
            nativeButton={false}
            render={notificationLink(href)}
            size="xs"
            variant="outline"
          >
            Details <IconExternalLink data-icon="inline-end" />
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}

export function NotificationBanner() {
  const { data } = api.notification.banner.useQuery(undefined, {
    refetchInterval: 60_000,
  })

  if (!data) return null

  return <NotificationViewBanner notification={data} />
}
