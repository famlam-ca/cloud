import {
  IconCircleCheckFilled,
  IconCircleDashed,
  IconProgress,
} from "@tabler/icons-react"
import { cn } from "cn"

import type { RoadmapView } from "@/modules/roadmap/helpers/group"

export const NOW_SECTION_ID = "now"
export const PLANNED_SECTION_ID = "planned"
export const SHIPPED_SECTION_ID = "shipped"

export function RoadmapSectionNav({
  horizons,
  inProgress,
  shipped,
}: Omit<RoadmapView, "counts">) {
  const links = [
    {
      count: inProgress.length,
      href: `#${NOW_SECTION_ID}`,
      icon: <IconProgress className="text-primary" />,
      label: "Building now",
    },
    ...horizons.map((horizon) => ({
      count: horizon.items.length,
      href: `#${horizon.id}`,
      icon: <IconCircleDashed className="text-muted-foreground" />,
      label: horizon.title,
    })),
    {
      count: shipped.length,
      href: `#${SHIPPED_SECTION_ID}`,
      icon: (
        <IconCircleCheckFilled className="text-green-600 dark:text-green-500" />
      ),
      label: "Shipped",
    },
  ]

  return (
    <nav aria-label="Roadmap sections" className="sticky top-8">
      <p className="text-muted-foreground mb-2 px-2 text-xs font-medium tracking-widest uppercase">
        On this page
      </p>
      <ul className="space-y-0.5">
        {links.map((link) => (
          <li key={link.href}>
            <a
              className={cn(
                "text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:ring-ring/50 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3",
                "[&_svg]:size-4 [&_svg]:shrink-0",
              )}
              href={link.href}
            >
              {link.icon}
              <span className="min-w-0 flex-1 truncate">{link.label}</span>
              <span className="font-mono text-xs tabular-nums">
                {link.count}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
