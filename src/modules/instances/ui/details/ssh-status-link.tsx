"use client"

import {
  type Icon,
  IconAlertTriangle,
  IconHelpCircle,
  IconLoader,
  IconPlugConnectedX,
  IconTerminal2,
} from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"

import { useSshStatus } from "@/modules/instances/hooks/use-ssh-status"
import type { Instance } from "@/modules/instances/schemas/instance"
import type { SshStatus } from "@/modules/instances/schemas/ssh-status"

type SshState = SshStatus["status"] | "checking" | "unknown"

/** Quiet while there is nothing to do, coloured when SSH needs attention. */
const STATES: Record<
  SshState,
  { className?: string; icon: Icon; iconClassName?: string; text: string }
> = {
  checking: {
    icon: IconLoader,
    iconClassName: "animate-spin",
    text: "Checking SSH…",
  },
  offline: { icon: IconPlugConnectedX, text: "SSH offline" },
  ready: {
    icon: IconTerminal2,
    iconClassName: "text-green-600 dark:text-green-500",
    text: "SSH ready",
  },
  starting: {
    className: "text-yellow-700 dark:text-yellow-500",
    icon: IconLoader,
    iconClassName: "animate-spin",
    text: "Waiting for SSH…",
  },
  unknown: { icon: IconHelpCircle, text: "SSH status unknown" },
  unresponsive: {
    className: "text-destructive",
    icon: IconAlertTriangle,
    text: "SSH not responding",
  },
}

/**
 * Whether an instance accepts SSH connections, as plain text for the header's
 * status line. Links to the page that explains it. Always shows something, so
 * it never appears or disappears while the instance changes state.
 */
export function SshStatusLink({
  href,
  instance,
}: {
  href?: Route
  instance: Pick<Instance, "id" | "status">
}) {
  const { data, isError } = useSshStatus(instance)

  let state: SshState = "checking"
  if (instance.status !== "running") state = "offline"
  else if (isError) state = "unknown"
  else if (data) state = data.status

  const { className, icon: StateIcon, iconClassName, text } = STATES[state]
  const classes = cn(
    "inline-flex items-center gap-1.5 whitespace-nowrap text-muted-foreground",
    className,
  )
  const content = (
    <>
      <StateIcon aria-hidden className={cn("size-4 shrink-0", iconClassName)} />
      {text}
    </>
  )

  if (!href) return <span className={classes}>{content}</span>

  return (
    <Link
      className={cn(
        classes,
        "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50",
      )}
      href={href}
    >
      {content}
    </Link>
  )
}
