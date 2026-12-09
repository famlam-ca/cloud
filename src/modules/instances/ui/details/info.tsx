"use client"

import {
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPower,
  IconRefresh,
  IconServer2,
  IconTrash,
} from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { PageHeader } from "@/components/page-header"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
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
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { api } from "@/lib/api/client"
import {
  formatInstanceStatus,
  getInstanceStatusAnimation,
  getInstanceStatusColor,
} from "@/modules/instances/helpers/status"
import type {
  Instance,
  InstancePowerActionEnum,
  InstanceStatusEnum,
} from "@/modules/instances/schemas/instance"
import { IPAddress } from "@/modules/instances/ui/shared/ip-address"

const TRANSITIONAL_STATUSES: InstanceStatusEnum[] = [
  "queued",
  "provisioning",
  "starting",
  "stopping",
  "restarting",
  "pending_deletion",
  "deleting",
]

function InstanceActions({ instance }: { instance: Instance }) {
  const router = useRouter()
  const utils = api.useUtils()
  const { copyToClipboard } = useCopyToClipboard()

  const startMutation = api.instance.start.useMutation({
    onError(error) {
      console.error("Error starting instance:", error)
      toast.error("Failed to start instance.", {
        description: error.message,
      })
    },
    onSuccess(data) {
      void utils.instance.get.invalidate({ id: data.id })
      void utils.activity.list.invalidate({
        instanceId: data.id,
        scope: "instance",
      })
    },
  })
  const rebootMutation = api.instance.reboot.useMutation({
    onError(error) {
      console.error("Error rebooting instance:", error)
      toast.error("Failed to reboot instance.", {
        description: error.message,
      })
    },
    onSuccess(data) {
      void utils.instance.get.invalidate({ id: data.id })
      void utils.activity.list.invalidate({
        instanceId: data.id,
        scope: "instance",
      })
    },
  })
  const shutdownMutation = api.instance.shutdown.useMutation({
    onError(error) {
      console.error("Error shutting down instance:", error)
      toast.error("Failed to shut down instance.", {
        description: error.message,
      })
    },
    onSuccess(data) {
      void utils.instance.get.invalidate({ id: data.id })
      void utils.activity.list.invalidate({
        instanceId: data.id,
        scope: "instance",
      })
    },
  })
  const stopMutation = api.instance.stop.useMutation({
    onError(error) {
      console.error("Error stopping instance:", error)
      toast.error("Failed to stop instance.", {
        description: error.message,
      })
    },
    onSuccess(data) {
      void utils.instance.get.invalidate({ id: data.id })
      void utils.activity.list.invalidate({
        instanceId: data.id,
        scope: "instance",
      })
    },
  })
  const deleteMutation = api.instance.delete.useMutation({
    onError(error) {
      console.error("Error deleting instance:", error)
      toast.error("Failed to delete instance.", {
        description: error.message,
      })
    },
    onSuccess(data) {
      router.push("../" as Route)
      void utils.instance.get.invalidate({ id: data.instanceId })
      void utils.activity.list.invalidate({
        instanceId: data.instanceId,
        scope: "instance",
      })
    },
  })

  const isTransitionalStatus = TRANSITIONAL_STATUSES.includes(instance.status)

  function isDisabled(action: InstancePowerActionEnum) {
    switch (action) {
      case "start":
        return instance.status !== "stopped"
      case "reboot":
        return instance.status !== "running"
      case "shutdown":
        return instance.status !== "running"
      case "stop":
        return instance.status === "stopped"
      default:
        return true
    }
  }

  const isDeletable =
    instance.status !== "provisioning" &&
    instance.status !== "pending_deletion" &&
    instance.status !== "deleting" &&
    instance.status !== "deleted"

  return (
    <AlertDialog>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>
          Actions <IconChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Power</DropdownMenuLabel>
            <DropdownMenuItem
              disabled={isDisabled("start") || isTransitionalStatus}
              onClick={() => startMutation.mutate({ id: instance.id })}
            >
              <IconPlayerPlayFilled /> Start
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDisabled("reboot") || isTransitionalStatus}
              onClick={() => rebootMutation.mutate({ id: instance.id })}
            >
              <IconRefresh /> Restart
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDisabled("shutdown") || isTransitionalStatus}
              onClick={() => shutdownMutation.mutate({ id: instance.id })}
            >
              <IconPower /> Shutdown
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive"
              disabled={isDisabled("stop")}
              onClick={() => stopMutation.mutate({ id: instance.id })}
            >
              <IconPlayerStopFilled /> Stop
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Instance</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => copyToClipboard(instance.id)}>
              <IconCopy /> Copy ID
            </DropdownMenuItem>
            <AlertDialogTrigger
              nativeButton={false}
              render={
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive"
                  disabled={!isDeletable}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                  onSelect={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                >
                  <IconTrash /> Delete
                </DropdownMenuItem>
              }
            />
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-destructive">
            <IconTrash />
          </AlertDialogMedia>
          <AlertDialogTitle>Are you sure?</AlertDialogTitle>
          <AlertDialogDescription>
            This action cannot be undone. Confirming will permanently delete the
            instance <strong>{instance.hostname}</strong> and all of its data.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={deleteMutation.isPending}
            variant="outline"
          >
            Keep instance
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={!isDeletable || deleteMutation.isPending}
            onClick={() => deleteMutation.mutate({ id: instance.id })}
            variant="destructive"
          >
            {deleteMutation.isPending && <Spinner />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function InstanceDetailsInfo({ instanceId }: { instanceId: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  const { data: instance } = api.instance.get.useQuery(
    { id: instanceId },
    {
      refetchInterval(query) {
        const status = query.state.data?.status
        if (!status) return false
        return TRANSITIONAL_STATUSES.includes(status) ? 2000 : false
      },
    },
  )

  if (!instance) {
    // The layout already 404s for unknown instances; this is only the gap
    // before the query has data on the client.
    return (
      <div aria-busy="true" className="flex items-center gap-4 pt-4">
        <Skeleton className="size-12 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </div>
    )
  }

  return (
    <PageHeader
      actions={<InstanceActions instance={instance} />}
      description={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {instance.ipAllocations.map((allocation) => (
            <IPAddress ipAddress={allocation.ipAddress} key={allocation.id} />
          ))}
          <span className="text-muted-foreground text-sm">
            {instance.cores} vCPU · {(instance.memory / 1024).toFixed(1)} GB RAM
            · {instance.disk} GB disk
          </span>
        </div>
      }
      eyebrow={
        <span className="inline-flex items-center gap-2">
          <span
            className={cn(
              "size-2 rounded-full",
              getInstanceStatusColor(instance.status),
              getInstanceStatusAnimation(instance.status),
            )}
          />
          {formatInstanceStatus(instance.status)}
        </span>
      }
      media={
        <span className="bg-primary/10 text-primary hidden size-12 shrink-0 items-center justify-center rounded-xl sm:flex">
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
  )
}
