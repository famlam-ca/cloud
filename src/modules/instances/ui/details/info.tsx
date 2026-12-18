"use client"

import {
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconServer2,
  IconTrash,
} from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import { usePathname, useRouter } from "next/navigation"
import * as React from "react"

import { ActionError } from "@/components/action-error"
import { PageHeader } from "@/components/page-header"
import { PendingLabel } from "@/components/pending-label"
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
} from "@/components/ui/responsive-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { api } from "@/lib/api/client"
import { organizationSlugFromPath } from "@/lib/organization-path"
import {
  canRequestPowerAction,
  formatInstanceStatus,
  getInstanceStatusAnimation,
  getInstanceStatusColor,
  isInstanceDeletable,
  isTransitionalStatus,
} from "@/modules/instances/helpers/status"
import {
  type InstancePowerAction,
  POWER_ACTION_LABELS,
  useInstancePowerAction,
} from "@/modules/instances/hooks/use-instance-power-action"
import type { Instance } from "@/modules/instances/schemas/instance"
import { SshStatusLink } from "@/modules/instances/ui/details/ssh-status-link"
import { IPAddress } from "@/modules/instances/ui/shared/ip-address"
import { POWER_ACTIONS } from "@/modules/instances/ui/shared/power-actions"

function InstanceActions({
  instance,
  power,
}: {
  instance: Instance
  power: InstancePowerAction
}) {
  const router = useRouter()
  const utils = api.useUtils()
  const { copyToClipboard } = useCopyToClipboard()
  const [confirmDelete, setConfirmDelete] = React.useState(false)

  const deleteMutation = api.instance.delete.useMutation({
    onSuccess(data) {
      router.push("../" as Route)
      void utils.instance.get.invalidate({ id: data.instanceId })
      void utils.instance.list.invalidate()
      void utils.activity.list.invalidate({
        instanceId: data.instanceId,
        scope: "instance",
      })
    },
  })

  const isDeletable = isInstanceDeletable(instance.status)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>
          Actions <IconChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Power</DropdownMenuLabel>
            {POWER_ACTIONS.map(({ action, icon: ActionIcon }) => (
              <DropdownMenuItem
                className={cn(
                  action === "stop" &&
                    "text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive",
                )}
                disabled={
                  power.isPending ||
                  !canRequestPowerAction(instance.status, action)
                }
                key={action}
                onClick={() => power.run(action, instance.id)}
              >
                <ActionIcon /> {POWER_ACTION_LABELS[action].label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Instance</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => copyToClipboard(instance.id)}>
              <IconCopy /> Copy ID
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive"
              disabled={!isDeletable}
              onClick={() => setConfirmDelete(true)}
            >
              <IconTrash /> Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <ResponsiveDialog
        onOpenChange={(open) => {
          if (deleteMutation.isPending) return
          deleteMutation.reset()
          setConfirmDelete(open)
        }}
        open={confirmDelete}
        variant="alert"
      >
        <ResponsiveDialogContent size="sm">
          <ResponsiveDialogHeader>
            <ResponsiveDialogMedia variant="destructive">
              <IconTrash />
            </ResponsiveDialogMedia>
            <ResponsiveDialogTitle>Are you sure?</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              This action cannot be undone. Confirming will permanently delete
              the instance <strong>{instance.hostname}</strong> and all of its
              data.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          {deleteMutation.error && (
            <ResponsiveDialogBody>
              <ActionError
                error={deleteMutation.error}
                title="The instance was not deleted"
              />
            </ResponsiveDialogBody>
          )}
          <ResponsiveDialogFooter>
            <ResponsiveDialogCancel disabled={deleteMutation.isPending}>
              Keep instance
            </ResponsiveDialogCancel>
            <ResponsiveDialogAction
              disabled={!isDeletable || deleteMutation.isPending}
              onClick={() => deleteMutation.mutate({ id: instance.id })}
              variant="destructive"
            >
              <PendingLabel
                pending={deleteMutation.isPending}
                pendingLabel="Deleting…"
              >
                Delete
              </PendingLabel>
            </ResponsiveDialogAction>
          </ResponsiveDialogFooter>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </>
  )
}

export function InstanceDetailsInfo({ instanceId }: { instanceId: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()
  const power = useInstancePowerAction()
  const pathname = usePathname()
  const slug = pathname ? organizationSlugFromPath(pathname) : undefined
  const accessHref = slug
    ? (`/orgs/${slug}/instances/${instanceId}/access` as Route)
    : undefined

  const { data: instance } = api.instance.get.useQuery(
    { id: instanceId },
    {
      refetchInterval(query) {
        const status = query.state.data?.status
        if (!status) return false
        return isTransitionalStatus(status) ? 2000 : false
      },
    },
  )

  if (!instance) {
    // The layout already 404s for unknown instances; this is only the gap
    // before the query has data on the client.
    return (
      <div aria-busy="true" className="flex items-start gap-4 pt-4">
        <Skeleton className="hidden size-12 rounded-xl sm:block" />
        <div className="space-y-1">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-8 w-56 md:h-9" />
          <Skeleton className="h-7 w-72 max-w-full" />
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        actions={<InstanceActions instance={instance} power={power} />}
        description={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex flex-wrap items-center gap-x-1">
              {instance.ipAllocations.map((allocation) => (
                <IPAddress
                  alwaysShowCopy
                  ipAddress={allocation.ipAddress}
                  key={allocation.id}
                />
              ))}
            </span>
            <span className="text-sm text-muted-foreground">
              {instance.cores} vCPU · {(instance.memory / 1024).toFixed(1)} GB
              RAM · {instance.disk} GB disk
            </span>
          </div>
        }
        eyebrow={
          // Everything that changes on its own lives on this line, at its end,
          // so a status change never moves the facts below the hostname.
          <div className="flex flex-wrap items-center gap-x-4">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span
                aria-hidden
                className={cn(
                  "size-2 rounded-full",
                  getInstanceStatusColor(instance.status),
                  getInstanceStatusAnimation(instance.status),
                )}
              />
              {formatInstanceStatus(instance.status)}
            </span>
            <span aria-live="polite" className="inline-flex">
              <SshStatusLink href={accessHref} instance={instance} />
            </span>
          </div>
        }
        media={
          <span className="hidden size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
            <IconServer2 className="size-6" />
          </span>
        }
        title={
          <span className="group/hostname inline-flex items-center gap-2">
            {instance.hostname}
            <Button
              aria-label="Copy hostname"
              className="opacity-0 group-hover/hostname:opacity-100 focus-visible:opacity-100"
              onClick={() => copyToClipboard(instance.hostname)}
              size="icon-sm"
              variant="ghost"
            >
              {isCopied ? <IconCheck className="text-primary" /> : <IconCopy />}
            </Button>
          </span>
        }
      />
      {power.failure && (
        <ActionError
          error={power.failure.error}
          onDismiss={power.clearFailure}
          title={`Couldn't ${POWER_ACTION_LABELS[power.failure.action].verb} ${instance.hostname}`}
        />
      )}
    </>
  )
}
