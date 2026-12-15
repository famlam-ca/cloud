"use client"

import { IconAlertTriangle, IconTrash } from "@tabler/icons-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"

export function DeleteSecurityGroupButton({
  attachedCount,
  name,
  securityGroupId,
  slug,
}: {
  attachedCount: number
  name: string
  securityGroupId: string
  slug: string
}) {
  const router = useRouter()
  const utils = api.useUtils()
  const [open, setOpen] = React.useState(false)

  const remove = api.securityGroup.delete.useMutation({
    onSuccess() {
      void utils.securityGroup.list.invalidate()
      void utils.organization.resourceSummary.invalidate()
      router.push(organizationPath(slug, "security-groups"))
    },
  })

  const attached = attachedCount > 0
  const pending = remove.isPending || remove.isSuccess

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        setOpen(next)
        if (next) remove.reset()
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogTrigger
        render={
          <Button
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            variant="outline"
          />
        }
      >
        <IconTrash /> Delete
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogMedia variant="destructive">
            <IconTrash />
          </ResponsiveDialogMedia>
          <ResponsiveDialogTitle>
            Delete &quot;{name}&quot;?
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {attached
              ? `It is still attached to ${attachedCount} instance${
                  attachedCount === 1 ? "" : "s"
                }. Detach it on each instance's Firewall tab first.`
              : "Its rules are removed from Proxmox. This cannot be undone."}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {remove.error && (
          <ResponsiveDialogBody>
            <Alert variant="destructive">
              <IconAlertTriangle />
              <AlertDescription>{remove.error.message}</AlertDescription>
            </Alert>
          </ResponsiveDialogBody>
        )}
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={pending}>
            Cancel
          </ResponsiveDialogCancel>
          <ResponsiveDialogAction
            disabled={pending || attached}
            onClick={() => remove.mutate({ id: securityGroupId })}
            variant="destructive"
          >
            {pending && <Spinner />}
            {pending ? "Deleting…" : "Delete"}
          </ResponsiveDialogAction>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
