"use client"

import {
  IconCheck,
  IconCopy,
  IconDatabaseExport,
  IconDots,
  IconExternalLink,
  IconPlayerStopFilled,
  IconShieldLock,
  IconTerminal2,
} from "@tabler/icons-react"
import { cn } from "cn"
import Link from "next/link"
import * as React from "react"

import { ActionError } from "@/components/action-error"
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
import { Spinner } from "@/components/ui/spinner"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { useDelayedFlag } from "@/hooks/use-delayed-flag"
import { canRequestPowerAction } from "@/modules/instances/helpers/status"
import {
  type InstancePowerAction,
  POWER_ACTION_LABELS,
} from "@/modules/instances/hooks/use-instance-power-action"
import type { InstanceListItem } from "@/modules/instances/schemas/instance"
import { POWER_ACTIONS } from "@/modules/instances/ui/shared/power-actions"

import { instanceHref, primaryIp } from "./parts"

/** Copies without closing the menu, so the check mark can be seen. */
function CopyMenuItem({ label, value }: { label: string; value: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  return (
    <DropdownMenuItem
      closeOnClick={false}
      onClick={() => void copyToClipboard(value)}
    >
      {isCopied ? <IconCheck /> : <IconCopy />}
      {isCopied ? "Copied" : label}
    </DropdownMenuItem>
  )
}

function ForceStopDialog({
  instance,
  onOpenChange,
  open,
  power,
}: {
  instance: InstanceListItem
  onOpenChange: (open: boolean) => void
  open: boolean
  power: InstancePowerAction
}) {
  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (power.isPending) return
        power.clearFailure()
        onOpenChange(next)
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogContent size="sm">
        <ResponsiveDialogHeader>
          <ResponsiveDialogMedia variant="destructive">
            <IconPlayerStopFilled />
          </ResponsiveDialogMedia>
          <ResponsiveDialogTitle>Force stop instance?</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            This cuts the power to{" "}
            <strong className="wrap-anywhere">{instance.hostname}</strong>{" "}
            without shutting it down first. Unsaved data can be lost.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {power.failure && (
          <ResponsiveDialogBody>
            <ActionError
              error={power.failure.error}
              title="The instance was not stopped"
            />
          </ResponsiveDialogBody>
        )}
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={power.isPending}>
            Keep running
          </ResponsiveDialogCancel>
          <ResponsiveDialogAction
            disabled={
              power.isPending || !canRequestPowerAction(instance.status, "stop")
            }
            onClick={() =>
              power.run("stop", instance.id, {
                onSuccess: () => onOpenChange(false),
              })
            }
            variant="destructive"
          >
            <PendingLabel pending={power.isPending} pendingLabel="Stopping…">
              Force stop
            </PendingLabel>
          </ResponsiveDialogAction>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

/** The menu of one row or card. Its failures show in `InstanceRowError`. */
export function InstanceRowActions({
  instance,
  power,
  slug,
}: {
  instance: InstanceListItem
  power: InstancePowerAction
  slug: string
}) {
  const [confirmStop, setConfirmStop] = React.useState(false)
  const showSpinner = useDelayedFlag(power.isPending)
  const ip = primaryIp(instance)

  function has(permission: string) {
    return instance.permissions.includes(permission)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={
                power.isPending
                  ? `Sending the power action to ${instance.hostname}`
                  : `Actions for ${instance.hostname}`
              }
              className="relative z-10 shrink-0"
              disabled={power.isPending}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          {showSpinner ? <Spinner /> : <IconDots />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">
              {instance.hostname}
            </DropdownMenuLabel>
            <DropdownMenuItem
              render={<Link href={instanceHref(slug, instance.id)} />}
            >
              <IconExternalLink /> Open
            </DropdownMenuItem>
            <DropdownMenuItem
              render={
                <Link href={instanceHref(slug, instance.id, "/access")} />
              }
            >
              <IconTerminal2 /> Access
            </DropdownMenuItem>
            {has("instance:backup") && (
              <DropdownMenuItem
                render={
                  <Link href={instanceHref(slug, instance.id, "/backups")} />
                }
              >
                <IconDatabaseExport /> Backups
              </DropdownMenuItem>
            )}
            {has("firewall:read") && (
              <DropdownMenuItem
                render={
                  <Link href={instanceHref(slug, instance.id, "/firewall")} />
                }
              >
                <IconShieldLock /> Firewall
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
          {has("instance:power") && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Power</DropdownMenuLabel>
                {POWER_ACTIONS.map(({ action, icon: ActionIcon }) => (
                  <DropdownMenuItem
                    className={cn(
                      action === "stop" &&
                        "text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20 *:[svg]:text-destructive",
                    )}
                    disabled={!canRequestPowerAction(instance.status, action)}
                    key={action}
                    onClick={() => {
                      if (action === "stop") {
                        power.clearFailure()
                        setConfirmStop(true)
                      } else {
                        power.run(action, instance.id)
                      }
                    }}
                  >
                    <ActionIcon /> {POWER_ACTION_LABELS[action].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {ip && <CopyMenuItem label="Copy IP address" value={ip} />}
            <CopyMenuItem label="Copy ID" value={instance.id} />
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <ForceStopDialog
        instance={instance}
        onOpenChange={setConfirmStop}
        open={confirmStop}
        power={power}
      />
    </>
  )
}

/**
 * Why the last power action of this row failed, or nothing. A failed force
 * stop is shown in its dialog instead.
 */
export function rowFailure(power: InstancePowerAction) {
  return power.failure?.action === "stop" ? null : power.failure
}

export function InstanceRowError({
  className,
  instance,
  power,
}: {
  className?: string
  instance: InstanceListItem
  power: InstancePowerAction
}) {
  const failure = rowFailure(power)
  if (!failure) return null

  return (
    <ActionError
      className={className}
      error={failure.error}
      onDismiss={power.clearFailure}
      title={`Couldn't ${POWER_ACTION_LABELS[failure.action].verb} ${instance.hostname}`}
    />
  )
}
