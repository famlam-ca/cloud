"use client"

import { IconTrash } from "@tabler/icons-react"
import { format } from "date-fns"
import { toast } from "sonner"

import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { formatBackupSize } from "@/modules/instances/helpers/backup"
import type { InstanceBackup } from "@/modules/instances/schemas/backup"

export function DeleteBackupDialog({
  backup,
  instanceId,
  isLatest,
  onOpenChange,
  open,
}: {
  backup: InstanceBackup | null
  instanceId: string
  isLatest: boolean
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const utils = api.useUtils()

  const deleteBackup = api.instanceBackup.delete.useMutation({
    onError(error) {
      toast.error("Failed to delete backup", { description: error.message })
    },
    onSuccess({ volid }) {
      utils.instanceBackup.list.setData({ instanceId }, (old) =>
        old ? { items: old.items.filter((b) => b.volid !== volid) } : old,
      )
      toast.success("Backup deleted")
      onOpenChange(false)
      void utils.instanceBackup.list.invalidate({ instanceId })
      void utils.activity.list.invalidate({ instanceId, scope: "instance" })
    },
  })

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (!deleteBackup.isPending) onOpenChange(next)
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogMedia variant="destructive">
            <IconTrash />
          </ResponsiveDialogMedia>
          <ResponsiveDialogTitle>Delete this backup?</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {backup ? (
              <>
                The backup from{" "}
                <span className="text-foreground font-medium">
                  {format(backup.createdAt, "PPp")}
                </span>{" "}
                ({formatBackupSize(backup.size)}) will be permanently deleted.
                {isLatest &&
                  " It is the most recent backup of this instance."}{" "}
                This cannot be undone.
              </>
            ) : null}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={deleteBackup.isPending}>
            Cancel
          </ResponsiveDialogCancel>
          <ResponsiveDialogAction
            disabled={!backup || deleteBackup.isPending}
            onClick={() =>
              backup && deleteBackup.mutate({ instanceId, volid: backup.volid })
            }
            variant="destructive"
          >
            {deleteBackup.isPending && <Spinner />}
            Delete backup
          </ResponsiveDialogAction>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
