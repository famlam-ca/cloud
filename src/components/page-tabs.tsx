import type { Icon } from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"

export interface PageTab {
  active: boolean
  count?: number
  href: Route
  icon?: Icon
  label: string
}

/**
 * Sub-navigation between the routes of one page (members / roles /
 * invitations, an instance's tabs). Scrolls sideways on narrow screens.
 */
export function PageTabs({
  className,
  label,
  tabs,
}: {
  className?: string
  /** Accessible name of the nav, e.g. "Members sections". */
  label: string
  tabs: PageTab[]
}) {
  if (tabs.length === 0) return null

  return (
    <nav
      aria-label={label}
      className={cn(
        "bg-muted/80 ring-foreground/5 flex max-w-full gap-1 self-start overflow-x-auto rounded-xl p-1 ring-1 scrollbar-none",
        className,
      )}
    >
      {tabs.map(({ active, count, href, icon: TabIcon, label: tabLabel }) => (
        <Link
          aria-current={active ? "page" : undefined}
          className={cn(
            "text-muted-foreground hover:text-foreground inline-flex h-8 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors",
            active && "bg-card text-foreground shadow-sm",
          )}
          href={href}
          key={href}
        >
          {TabIcon && (
            <TabIcon
              aria-hidden
              className={cn("size-4", active && "text-primary")}
            />
          )}
          {tabLabel}
          {count !== undefined && count > 0 && (
            <span
              className={cn(
                "rounded-full px-1.5 text-xs tabular-nums",
                active
                  ? "bg-primary/10 text-primary"
                  : "bg-foreground/5 text-muted-foreground",
              )}
            >
              {count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  )
}
