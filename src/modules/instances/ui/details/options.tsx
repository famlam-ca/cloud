"use client"

import type { Icon } from "@tabler/icons-react"
import {
  IconDatabaseExport,
  IconSettings,
  IconWorld,
} from "@tabler/icons-react"
import { formatDistanceToNow } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type * as React from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api/client"
import { organizationSlugFromPath } from "@/lib/organization-path"
import { useSetBackupEnabled } from "@/modules/instances/hooks/use-set-backup-enabled"

function backupSummary(instance: {
  backupLastError: string | null
  backupLastRunAt: Date | null
  backupLastStatus: "completed" | "failed" | "running" | null
}) {
  if (instance.backupLastStatus === "running") return "Backup running..."
  if (!instance.backupLastRunAt) return "Next backup runs at 2 am"

  const when = formatDistanceToNow(instance.backupLastRunAt, {
    addSuffix: true,
  })

  return instance.backupLastStatus === "failed"
    ? `Last backup failed ${when}`
    : `Last backup ${when}`
}

export function InstanceOptions({ instanceId }: { instanceId: string }) {
  const utils = api.useUtils()

  const [instance] = api.instance.get.useSuspenseQuery({ id: instanceId })
  const { data: access } = api.access.forInstance.useQuery({ instanceId })
  const canManageBackups = !!access?.permissions.includes("instance:backup")
  const canUpdate = !!access?.permissions.includes("instance:update")

  const pathname = usePathname()
  const slug = pathname ? organizationSlugFromPath(pathname) : undefined
  const backupsHref = slug
    ? (`/orgs/${slug}/instances/${instanceId}/backups` as Route)
    : null

  const toggleInternetAccessMutation =
    api.instance.toggleInternetAccess.useMutation({
      onError(error) {
        console.error("Error toggling internet access:", error)
      },
      onSuccess(data) {
        utils.instance.get.setData({ id: data.id }, (old) =>
          old ? { ...old, internetAccess: data.internetAccess } : old,
        )
        void utils.instance.firewallStatus.invalidate({ instanceId: data.id })
        void utils.activity.list.invalidate({
          instanceId: data.id,
          scope: "instance",
        })
      },
    })

  const setBackupEnabledMutation = useSetBackupEnabled()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconSettings className="text-primary size-5" />
          Options
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        <OptionRow
          checked={instance.backupEnabled}
          description={
            <>
              {instance.backupEnabled
                ? backupSummary(instance)
                : "Nightly backups of the whole disk."}
              {canManageBackups && backupsHref && (
                <>
                  {" · "}
                  <Link
                    className="text-primary underline-offset-4 hover:underline"
                    href={backupsHref}
                  >
                    Manage backups
                  </Link>
                </>
              )}
            </>
          }
          disabled={!canManageBackups}
          icon={IconDatabaseExport}
          id={`${instance.id}-backups`}
          onCheckedChange={(enabled) =>
            setBackupEnabledMutation.mutate({ enabled, id: instance.id })
          }
          pending={setBackupEnabledMutation.isPending}
          title="Backups"
        />
        <OptionRow
          checked={instance.internetAccess}
          description={
            instance.internetAccess
              ? "The instance can reach the internet."
              : "Outbound traffic to the internet is blocked."
          }
          disabled={!canUpdate}
          error={
            toggleInternetAccessMutation.error
              ? `Could not change internet access: ${toggleInternetAccessMutation.error.message}`
              : undefined
          }
          icon={IconWorld}
          id={`${instance.id}-internet`}
          onCheckedChange={() =>
            toggleInternetAccessMutation.mutate({ id: instance.id })
          }
          pending={toggleInternetAccessMutation.isPending}
          title="Internet access"
        />
      </CardContent>
    </Card>
  )
}

function OptionRow({
  checked,
  description,
  disabled = false,
  error,
  icon: OptionIcon,
  id,
  onCheckedChange,
  pending,
  title,
}: {
  checked: boolean
  description: React.ReactNode
  disabled?: boolean
  error?: string
  icon: Icon
  id: string
  onCheckedChange: (checked: boolean) => void
  pending: boolean
  title: string
}) {
  return (
    <div className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
        <OptionIcon className="size-4" />
      </span>
      <label className="flex-1 cursor-pointer" htmlFor={id}>
        <span className="block font-medium">{title}</span>
        <span className="text-muted-foreground block text-xs">
          {description}
        </span>
        {error && (
          <span className="text-destructive block text-xs" role="alert">
            {error}
          </span>
        )}
      </label>
      {pending && <Spinner />}
      <Switch
        checked={checked}
        disabled={pending || disabled}
        id={id}
        onCheckedChange={onCheckedChange}
      />
    </div>
  )
}
