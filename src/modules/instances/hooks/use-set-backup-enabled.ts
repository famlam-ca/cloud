"use client"

import { toast } from "sonner"

import { api } from "@/lib/api/client"

/** Turns scheduled backups on or off and keeps every view of them in sync. */
export function useSetBackupEnabled() {
  const utils = api.useUtils()

  return api.instance.setBackupEnabled.useMutation({
    onError(error) {
      toast.error("Failed to change backups", {
        description: error.message,
      })
    },
    onSuccess(data) {
      utils.instance.get.setData({ id: data.id }, (old) =>
        old ? { ...old, backupEnabled: data.backupEnabled } : old,
      )
      utils.instanceBackup.overview.setData({ instanceId: data.id }, (old) =>
        old ? { ...old, enabled: data.backupEnabled } : old,
      )
      toast.success(
        data.backupEnabled
          ? "Automatic backups turned on"
          : "Automatic backups turned off",
      )
      void utils.instanceBackup.overview.invalidate({ instanceId: data.id })
      void utils.activity.list.invalidate({
        instanceId: data.id,
        scope: "instance",
      })
    },
  })
}
