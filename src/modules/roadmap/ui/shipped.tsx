import { IconCircleCheckFilled } from "@tabler/icons-react"

import type { RoadmapItem } from "@/modules/roadmap/data/roadmap"
import { RichTitle } from "@/modules/roadmap/ui/rich-title"
import { RoadmapEmpty, RoadmapSection } from "@/modules/roadmap/ui/section"
import { SHIPPED_SECTION_ID } from "@/modules/roadmap/ui/section-nav"

export function RoadmapShipped({ items }: { items: RoadmapItem[] }) {
  return (
    <RoadmapSection
      count={items.length}
      description="Done and live on the platform."
      id={SHIPPED_SECTION_ID}
      title="Shipped"
    >
      {items.length === 0 ? (
        <RoadmapEmpty>Nothing shipped yet.</RoadmapEmpty>
      ) : (
        <ul className="bg-card/60 ring-foreground/10 grid gap-x-8 gap-y-4 rounded-xl p-5 ring-1 backdrop-blur-sm sm:grid-cols-2">
          {items.map((item) => (
            <li className="flex gap-3" key={item.title}>
              <IconCircleCheckFilled
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-500"
              />
              <div className="min-w-0">
                <p className="text-sm leading-relaxed">
                  <RichTitle title={item.title} />
                </p>
                {item.note && (
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {item.note}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </RoadmapSection>
  )
}
