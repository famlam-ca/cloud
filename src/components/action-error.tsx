"use client"

import { IconAlertTriangle, IconX } from "@tabler/icons-react"
import { cn } from "cn"
import type * as React from "react"

import { ErrorDetail } from "@/components/query-error"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** Errors whose message is written for the user and explains itself. */
const PLAIN_ERROR_CODES = new Set([
  "CONFLICT",
  "FORBIDDEN",
  "NOT_FOUND",
  "PRECONDITION_FAILED",
])

/** The part of a tRPC client error the UI needs. */
export interface ActionErrorLike {
  data?: { code: string } | null
  message: string
}

/**
 * Inline error for an action or refresh that failed, shown next to what
 * failed. Says whose fault it is, with the technical detail underneath.
 */
export function ActionError({
  children,
  className,
  error,
  note,
  onDismiss,
  title,
}: {
  /** Extra controls under the text, e.g. a "Try again" button. */
  children?: React.ReactNode
  className?: string
  error: ActionErrorLike
  /** What the failure means for what is on screen. */
  note?: string
  onDismiss?: () => void
  title: string
}) {
  const code = error.data?.code
  const isPlain = code !== undefined && PLAIN_ERROR_CODES.has(code)
  const explanation = isPlain
    ? error.message
    : code
      ? "This is a problem on our side, not something you did."
      : "We couldn't reach the server. Check your connection and try again."

  return (
    <Alert
      className={cn("text-left whitespace-normal", className)}
      variant="destructive"
    >
      <IconAlertTriangle />
      <AlertTitle className="wrap-anywhere">{title}</AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
        <span className="wrap-anywhere">
          {explanation}
          {note && ` ${note}`}
        </span>
        {!isPlain && <ErrorDetail message={error.message} />}
        {children}
      </AlertDescription>
      {onDismiss && (
        <AlertAction>
          <Button
            aria-label="Dismiss error"
            onClick={onDismiss}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <IconX />
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}
