"use client"

import { cn } from "cn"
import type * as React from "react"

import { Spinner } from "@/components/ui/spinner"
import { useDelayedFlag } from "@/hooks/use-delayed-flag"

const LABEL = "inline-flex items-center justify-center gap-1.5"

/**
 * Button label that changes to a spinner and `pendingLabel` while `pending`.
 * Both labels share one grid cell, so the button keeps its width. Disable the
 * button with the undelayed pending state yourself.
 */
export function PendingLabel({
  children,
  pending,
  pendingLabel,
}: {
  children: React.ReactNode
  pending: boolean
  /** Present tense, e.g. "Deleting…". */
  pendingLabel: string
}) {
  const isShown = useDelayedFlag(pending)

  return (
    <span className="grid *:col-start-1 *:row-start-1">
      <span className={cn(LABEL, isShown && "invisible")}>{children}</span>
      <span className={cn(LABEL, !isShown && "invisible")}>
        {/* Keeps the spinner's room, so showing it doesn't widen the button. */}
        <span className="size-4">{isShown && <Spinner />}</span>
        {pendingLabel}
      </span>
    </span>
  )
}
