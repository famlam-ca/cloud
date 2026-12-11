import { cn } from "cn"
import type * as React from "react"

interface PageHeaderProps {
  actions?: React.ReactNode
  className?: string
  description?: React.ReactNode
  /** Small line above the title, e.g. the organization or parent section. */
  eyebrow?: React.ReactNode
  /** Leading visual, e.g. a status icon. */
  media?: React.ReactNode
  title: React.ReactNode
}

/**
 * Title block at the top of every client-area page. Sits on the page
 * background (not in a card) so content cards below read as the page body.
 */
export function PageHeader({
  actions,
  className,
  description,
  eyebrow,
  media,
  title,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 pt-4 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="flex items-start gap-4">
        {media}
        <div className="space-y-1">
          {eyebrow && (
            <div className="text-primary text-sm font-medium">{eyebrow}</div>
          )}
          <h1 className="font-heading truncate text-2xl font-semibold tracking-tight md:text-3xl wrap-break-word whitespace-normal">
            {title}
          </h1>
          {description && (
            <div className="text-muted-foreground max-w-prose text-sm md:text-base">
              {description}
            </div>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  )
}

/** Vertical stack every client page uses: header, then content blocks. */
export function PageBody({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <div className={cn("flex flex-col gap-6", className)}>{children}</div>
}
