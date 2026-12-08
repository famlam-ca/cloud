"use client"

import {
  IconDatabaseExport,
  IconSettings,
  IconWorld,
} from "@tabler/icons-react"
import { formatDistanceToNow } from "date-fns"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemMedia } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"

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

  const toggleInternetAccessMutation =
    api.instance.toggleInternetAccess.useMutation({
      onError(error) {
        console.error("Error toggling internet access:", error)
        toast.error("Failed to toggle internet access", {
          description: error.message,
        })
      },
      onSuccess(data) {
        utils.instance.get.setData({ id: data.id }, (old) =>
          old ? { ...old, internetAccess: data.internetAccess } : old,
        )
        void utils.activity.list.invalidate({
          instanceId: data.id,
          scope: "instance",
        })
      },
    })

  const setBackupEnabledMutation = api.instance.setBackupEnabled.useMutation({
    onError(error) {
      console.error("Error toggling backup:", error)
      toast.error("Failed to toggle backup", {
        description: error.message,
      })
    },
    onSuccess(data) {
      utils.instance.get.setData({ id: data.id }, (old) =>
        old ? { ...old, backupEnabled: data.backupEnabled } : old,
      )
      void utils.activity.list.invalidate({
        instanceId: data.id,
        scope: "instance",
      })
    },
  })

  return (
    <Card className="gap-4">
      <CardHeader className="px-8">
        <CardTitle className="flex items-center gap-2">
          <IconSettings className="stroke-primary size-5" />
          <p className="text-lg uppercase">Options</p>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <div className="flex flex-row flex-wrap">
          <Item className="w-auto shrink-0 items-start gap-2">
            <ItemMedia className="mt-1" variant="icon">
              <IconDatabaseExport className="stroke-primary size-6" />
            </ItemMedia>
            <div className="flex flex-col gap-2">
              <ItemActions>
                <Button
                  disabled={setBackupEnabledMutation.isPending}
                  onClick={() =>
                    setBackupEnabledMutation.mutate({
                      enabled: !instance.backupEnabled,
                      id: instance.id,
                    })
                  }
                  variant={instance.backupEnabled ? "outline" : "default"}
                >
                  {setBackupEnabledMutation.isPending && <Spinner />}
                  {instance.backupEnabled ? "Disable" : "Enable"}
                </Button>
              </ItemActions>
              <ItemContent>
                <p className="ml-1 uppercase">Backups</p>
                {instance.backupEnabled && (
                  <p className="text-muted-foreground ml-1 text-xs">
                    {backupSummary(instance)}
                  </p>
                )}
              </ItemContent>
            </div>
          </Item>

          {/* <Item className="w-auto shrink-0 items-start gap-2">
            <ItemMedia className="mt-1" variant="icon">
              <GroupIcon className="size-6 stroke-primary" />
            </ItemMedia>
            <div className="flex flex-col gap-2">
              <ItemActions>
                <Button disabled onClick={() => alert("Coming soon!")}>
                  Select group
                </Button>
              </ItemActions>
              <ItemContent>
                <p className="ml-1 uppercase">Placement Group</p>
              </ItemContent>
            </div>
          </Item> */}

          <Item className="w-auto shrink-0 items-start gap-2">
            <ItemMedia className="mt-1" variant="icon">
              <IconWorld className="stroke-primary size-6" />
            </ItemMedia>
            <div className="flex flex-col gap-2">
              <ItemActions>
                <Button
                  disabled={toggleInternetAccessMutation.isPending}
                  onClick={() =>
                    toggleInternetAccessMutation.mutate({
                      id: instance.id,
                    })
                  }
                  variant={instance.internetAccess ? "outline" : "default"}
                >
                  {toggleInternetAccessMutation.isPending && <Spinner />}
                  {instance.internetAccess ? "Disable" : "Enable"}
                </Button>
              </ItemActions>
              <ItemContent>
                <p className="ml-1 uppercase">Internet Access</p>
              </ItemContent>
            </div>
          </Item>
        </div>
      </CardContent>
    </Card>
  )
}
