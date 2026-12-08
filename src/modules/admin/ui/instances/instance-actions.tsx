"use client"

import {
  IconDatabaseExport,
  IconDots,
  IconPlayerPlay,
  IconPlayerStop,
  IconPower,
  IconRefresh,
  IconRotateClockwise,
  IconTrash,
  IconWall,
} from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api/client"
import type { InstancePowerActionEnum } from "@/modules/instances/schemas/instance"

import { ConfirmDialog } from "../shared/confirm-dialog"

type InstanceLike = {
  backupEnabled: boolean
  deletedAt: Date | null
  hostname: string
  id: string
  status: string
}

/** Invalidate everything that shows instances after an admin action. */
function useInvalidateInstances() {
  const utils = api.useUtils()
  return () =>
    Promise.all([
      utils.admin.instance.invalidate(),
      utils.admin.overview.invalidate(),
    ])
}

export function InstanceActionsMenu({
  instance,
  trigger = "icon",
}: {
  instance: InstanceLike
  trigger?: "icon" | "button"
}) {
  const invalidate = useInvalidateInstances()
  const [confirm, setConfirm] = React.useState<
    "delete" | "stop" | "backup-off" | null
  >(null)

  const onError = (error: { message: string }) => toast.error(error.message)

  const power = api.admin.instance.power.useMutation({
    onError,
    async onSuccess(_, { action }) {
      toast.success(`${action[0].toUpperCase()}${action.slice(1)} queued`)
      setConfirm(null)
      await invalidate()
    },
  })
  const remove = api.admin.instance.delete.useMutation({
    onError,
    async onSuccess() {
      toast.success(`${instance.hostname} scheduled for deletion`)
      setConfirm(null)
      await invalidate()
    },
  })
  const backupNow = api.admin.instance.backupNow.useMutation({
    onError,
    onSuccess: () => toast.success("Backup queued"),
  })
  const setBackup = api.admin.instance.setBackupEnabled.useMutation({
    onError,
    async onSuccess(data) {
      toast.success(data.backupEnabled ? "Backups enabled" : "Backups disabled")
      setConfirm(null)
      await invalidate()
    },
  })
  const firewallSync = api.admin.instance.retryFirewallSync.useMutation({
    onError,
    async onSuccess() {
      toast.success("Firewall sync queued")
      await invalidate()
    },
  })
  const refresh = api.admin.instance.refreshStatus.useMutation({
    onError,
    async onSuccess(data) {
      toast.success(`Proxmox reports ${data.proxmox}`)
      await invalidate()
    },
  })

  const deleted = !!instance.deletedAt
  const runPower = (action: InstancePowerActionEnum) =>
    power.mutate({ action, id: instance.id })

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            trigger === "icon" ? (
              <Button
                aria-label={`Actions for ${instance.hostname}`}
                size="icon"
                variant="ghost"
              />
            ) : (
              <Button variant="outline" />
            )
          }
        >
          {trigger === "icon" ? (
            <IconDots className="text-muted-foreground" />
          ) : (
            <>
              Actions
              <IconDots />
            </>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{instance.hostname}</DropdownMenuLabel>
            <DropdownMenuItem
              disabled={deleted || instance.status !== "stopped"}
              onClick={() => runPower("start")}
            >
              <IconPlayerPlay />
              Start
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={deleted || instance.status !== "running"}
              onClick={() => runPower("reboot")}
            >
              <IconRotateClockwise />
              Reboot
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={deleted || instance.status !== "running"}
              onClick={() => runPower("shutdown")}
            >
              <IconPower />
              Shut down
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={deleted || instance.status === "stopped"}
              onClick={() => setConfirm("stop")}
            >
              <IconPlayerStop />
              Force stop
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              disabled={deleted}
              onClick={() => refresh.mutate({ id: instance.id })}
            >
              <IconRefresh />
              Refresh status
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={deleted}
              onClick={() => firewallSync.mutate({ id: instance.id })}
            >
              <IconWall />
              Sync firewall
            </DropdownMenuItem>
            {instance.backupEnabled ? (
              <>
                <DropdownMenuItem
                  disabled={deleted}
                  onClick={() => backupNow.mutate({ id: instance.id })}
                >
                  <IconDatabaseExport />
                  Back up now
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={deleted}
                  onClick={() => setConfirm("backup-off")}
                >
                  <IconDatabaseExport />
                  Disable backups
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuItem
                disabled={deleted}
                onClick={() =>
                  setBackup.mutate({ enabled: true, id: instance.id })
                }
              >
                <IconDatabaseExport />
                Enable backups
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={deleted}
            onClick={() => setConfirm("delete")}
            variant="destructive"
          >
            <IconTrash />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        confirmLabel="Force stop"
        description={`This pulls the plug on ${instance.hostname}, like holding the power button. Unsaved data in the guest is lost.`}
        destructive
        onConfirm={() => runPower("stop")}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "stop"}
        pending={power.isPending}
        title="Force stop instance?"
      />
      <ConfirmDialog
        confirmLabel="Disable backups"
        description="The schedule is removed. Existing backups stay on the backup storage until Proxmox prunes them."
        onConfirm={() => setBackup.mutate({ enabled: false, id: instance.id })}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "backup-off"}
        pending={setBackup.isPending}
        title={`Disable backups for ${instance.hostname}?`}
      />
      <ConfirmDialog
        confirmLabel="Delete instance"
        confirmText={instance.hostname}
        description="The instance stops and is destroyed in Proxmox after the deletion grace period. Its organization sees this in their activity."
        destructive
        onConfirm={() => remove.mutate({ id: instance.id })}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "delete"}
        pending={remove.isPending}
        title={`Delete ${instance.hostname}?`}
      />
    </>
  )
}
