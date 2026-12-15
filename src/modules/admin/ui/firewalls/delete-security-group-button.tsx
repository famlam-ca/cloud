"use client"

import { IconTrash } from "@tabler/icons-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

import { ConfirmDialog } from "../shared/confirm-dialog"

export function DeleteSecurityGroupButton({
  attachedCount,
  id,
  name,
  organizationName,
}: {
  attachedCount: number
  id: string
  name: string
  organizationName: string
}) {
  const router = useRouter()
  const utils = api.useUtils()
  const [open, setOpen] = React.useState(false)

  const remove = api.admin.securityGroup.delete.useMutation({
    onSuccess() {
      router.push("/admin/firewalls/security-groups")
      void Promise.all([
        utils.admin.securityGroup.list.invalidate(),
        utils.admin.overview.invalidate(),
      ])
    },
  })

  const attached = attachedCount > 0
  const pending = remove.isPending || remove.isSuccess

  return (
    <>
      <Button
        disabled={attached}
        onClick={() => {
          remove.reset()
          setOpen(true)
        }}
        title={attached ? "Detach it from every instance first" : undefined}
        variant="destructive"
      >
        <IconTrash />
        Delete
      </Button>
      <ConfirmDialog
        confirmDisabled={attached}
        confirmLabel={pending ? "Deleting…" : "Delete"}
        description={
          attached
            ? `It is still attached to ${plural(attachedCount, "live instance")}. Detach it on each instance's Firewall tab first.`
            : `Its rules are removed from Proxmox. ${organizationName} sees the deletion in its activity log under your name. This cannot be undone.`
        }
        destructive
        error={remove.error?.message}
        onConfirm={() => remove.mutate({ id })}
        onOpenChange={setOpen}
        open={open}
        pending={pending}
        title={`Delete "${name}"?`}
      />
    </>
  )
}
