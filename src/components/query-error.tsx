"use client"

import { IconAlertTriangle, IconCheck, IconCopy } from "@tabler/icons-react"
import { useQueryErrorResetBoundary } from "@tanstack/react-query"
import { cn } from "cn"
import { type ErrorInfo, catchError } from "next/error"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"

const DEFAULT_DESCRIPTION =
  "This is a problem on our side, not something you did."

export interface QueryErrorProps {
  className?: string
  /** Plain-words sentence on what failed and whose fault it is. */
  description?: React.ReactNode
  /** Technical detail, e.g. the server message. Shown with a copy button. */
  message?: string
  onRetry?: () => void
  title?: string
}

/** Technical detail of an error in monospace, with a copy button. */
export function ErrorDetail({ message }: { message: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  return (
    <div className="flex max-w-full items-start gap-1 rounded-md bg-muted py-1 pr-1 pl-2.5">
      <code className="min-w-0 flex-1 py-1 text-left font-mono text-xs wrap-anywhere text-muted-foreground">
        {message}
      </code>
      <Button
        aria-label={isCopied ? "Copied" : "Copy error message"}
        onClick={() => void copyToClipboard(message)}
        size="icon-xs"
        title={isCopied ? "Copied" : "Copy error message"}
        type="button"
        variant="ghost"
      >
        {isCopied ? <IconCheck /> : <IconCopy />}
      </Button>
    </div>
  )
}

/** Error state shown in place of content that failed to load. */
export function QueryError({
  className,
  description,
  message,
  onRetry,
  title = "Could not load this",
}: QueryErrorProps) {
  return (
    <Empty className={cn("border bg-card py-12", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconAlertTriangle />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {message || onRetry ? (
        <EmptyContent>
          {message && <ErrorDetail message={message} />}
          {onRetry && (
            <Button onClick={onRetry} size="sm" type="button" variant="outline">
              Try again
            </Button>
          )}
        </EmptyContent>
      ) : null}
    </Empty>
  )
}

type QueryErrorFallbackProps = Omit<QueryErrorProps, "message" | "onRetry">

function QueryErrorRetry({
  error,
  reset,
  ...props
}: QueryErrorFallbackProps & { error: unknown; reset: () => void }) {
  const queryReset = useQueryErrorResetBoundary()

  return (
    <QueryError
      description={DEFAULT_DESCRIPTION}
      {...props}
      message={error instanceof Error ? error.message : String(error)}
      onRetry={() => {
        // Let failed suspense queries fetch again, then re-render the box.
        queryReset.reset()
        reset()
      }}
    />
  )
}

function QueryErrorFallback(
  props: QueryErrorFallbackProps,
  { error, reset }: ErrorInfo,
) {
  return <QueryErrorRetry {...props} error={error} reset={reset} />
}

/** Error boundary that shows `QueryError` with a retry button. */
export const QueryErrorBoundary = catchError(QueryErrorFallback)

/**
 * One box of a page that loads its own data: shows `fallback` while its
 * suspense queries load and a `QueryError` in its place if they fail, so the
 * rest of the page stays usable.
 */
export function QueryBoundary({
  children,
  fallback,
  ...errorProps
}: QueryErrorFallbackProps & {
  children: React.ReactNode
  fallback: React.ReactNode
}) {
  return (
    <QueryErrorBoundary {...errorProps}>
      <React.Suspense fallback={fallback}>{children}</React.Suspense>
    </QueryErrorBoundary>
  )
}
