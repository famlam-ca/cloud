import type { RoadmapItem } from "@/modules/roadmap/data/roadmap"
import { RichTitle } from "@/modules/roadmap/ui/rich-title"
import { RoadmapEmpty, RoadmapSection } from "@/modules/roadmap/ui/section"
import { NOW_SECTION_ID } from "@/modules/roadmap/ui/section-nav"

export function RoadmapNow({ items }: { items: RoadmapItem[] }) {
  return (
    <RoadmapSection
      count={items.length}
      description="Actively being worked on."
      id={NOW_SECTION_ID}
      title="Building now"
    >
      {items.length === 0 ? (
        <RoadmapEmpty>Nothing in progress right now.</RoadmapEmpty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {items.map((item) => (
            <li
              className="relative overflow-hidden rounded-xl bg-card/80 p-5 shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm"
              key={item.title}
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-linear-to-r from-primary/70 to-primary/0"
              />
              <p className="flex items-center gap-2 text-[0.625rem] font-semibold tracking-widest text-primary uppercase">
                <span aria-hidden="true" className="relative flex size-2">
                  <span className="absolute inline-flex size-full rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
                  <span className="relative inline-flex size-2 rounded-full bg-primary" />
                </span>
                In progress
              </p>
              <h3 className="mt-3 text-base leading-snug font-semibold">
                <RichTitle title={item.title} />
              </h3>
              {item.note && (
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {item.note}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </RoadmapSection>
  )
}
