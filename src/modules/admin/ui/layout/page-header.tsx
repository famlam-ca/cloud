import * as React from "react"

import { Card } from "@/components/ui/card"

interface AdminPageHeaderProps {
  actions?: React.ReactNode
  children?: React.ReactNode
  description: string
  title: string
}

/**
 * Header card shared by every admin page: title, on-line description, the
 * page's primary action, and an optional sub-nav underneath.
 */
export function AdminPageHeader({
  actions,
  children,
  description,
  title,
}: AdminPageHeaderProps) {
  return (
    <Card className={children ? "gap-6 pb-0" : "gap-0"}>
      <header className="flex flex-wrap items-end justify-between gap-4 px-(--card-spacing)">
        <div className="min-w-0 space-y-1">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            {title}
          </h1>
          <p className="text-muted-foreground text-sm">{description}</p>
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </header>
      {children ? <div className="px-(--card-spacing)">{children}</div> : null}
    </Card>
  )
}

export function AdminPage({
  children,
  header,
}: {
  children: React.ReactNode
  header: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-4">
      {header}
      <div className="min-w-0">{children}</div>
    </div>
  )
}
