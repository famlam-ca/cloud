import { IconCircleDashed } from "@tabler/icons-react"
import { cn } from "cn"

import type { RoadmapHorizon } from "@/modules/roadmap/helpers/group"
import { RichTitle } from "@/modules/roadmap/ui/rich-title"
import { RoadmapEmpty, RoadmapSection } from "@/modules/roadmap/ui/section"
import { PLANNED_SECTION_ID } from "@/modules/roadmap/ui/section-nav"

/**
 * Planned work as a timeline. The rail is solid for the nearest horizon and
 * dashed after it, because plans further out are less certain.
 */
export function RoadmapHorizons({ horizons }: { horizons: RoadmapHorizon[] }) {
  const count = horizons.reduce((sum, horizon) => sum + horizon.items.length, 0)

  return (
    <RoadmapSection
      count={count}
      description="Ordered from next up to far-off ideas. Further out means less certain."
      id={PLANNED_SECTION_ID}
      title="Planned"
    >
      {horizons.length === 0 ? (
        <RoadmapEmpty>Nothing planned yet.</RoadmapEmpty>
      ) : (
        <ol>
          {horizons.map((horizon, index) => {
            const isNext = index === 0
            const isLast = index === horizons.length - 1

            return (
              <li
                className={cn("relative pl-9", !isLast && "pb-10")}
                key={horizon.id}
              >
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-6 -bottom-1 left-[7px] border-l-2",
                      index === 0
                        ? "border-foreground/25"
                        : "border-foreground/15 border-dashed",
                    )}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    "bg-background absolute top-1 left-0 size-4 rounded-full border-2",
                    isNext ? "border-foreground/60" : "border-foreground/25",
                  )}
                />

                <div
                  className="flex scroll-mt-8 items-baseline justify-between gap-4"
                  id={horizon.id}
                >
                  <h3 className="min-w-0 text-base leading-snug font-semibold">
                    <span className="text-muted-foreground mr-2 font-mono text-xs font-normal tabular-nums">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {horizon.title}
                  </h3>
                  <span className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums">
                    {horizon.items.length}
                  </span>
                </div>

                <ul className="bg-card/80 ring-foreground/10 mt-3 divide-y overflow-hidden rounded-xl shadow-sm ring-1 backdrop-blur-sm">
                  {horizon.items.map((item) => (
                    <li className="flex gap-3 px-4 py-3" key={item.title}>
                      <IconCircleDashed
                        aria-hidden="true"
                        className="text-muted-foreground mt-0.5 size-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm leading-relaxed font-medium">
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
              </li>
            )
          })}
        </ol>
      )}
    </RoadmapSection>
  )
}
