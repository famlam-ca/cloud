import { cn } from "cn"

import type { RoadmapView } from "@/modules/roadmap/helpers/group"

export function RoadmapSummary({ counts }: Pick<RoadmapView, "counts">) {
  const percent = counts.total
    ? Math.round((counts.shipped / counts.total) * 100)
    : 0

  const segments = [
    {
      className: "bg-green-600 dark:bg-green-500",
      count: counts.shipped,
      label: "Shipped",
    },
    {
      className: "bg-primary",
      count: counts.building,
      label: "In progress",
    },
    {
      className: "bg-foreground/15",
      count: counts.planned,
      label: "Planned",
    },
  ]

  return (
    <div className="rounded-xl bg-card/80 p-5 shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium">
          <span className="font-mono text-2xl font-semibold tabular-nums">
            {counts.shipped}
          </span>
          <span className="text-muted-foreground">
            {" "}
            of {counts.total} shipped
          </span>
        </p>
        <span className="font-mono text-sm text-muted-foreground tabular-nums">
          {percent}%
        </span>
      </div>

      <div
        aria-hidden="true"
        className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
      >
        {segments.map(
          (segment) =>
            segment.count > 0 && (
              <div
                className={cn(
                  "h-full first:rounded-l-full last:rounded-r-full",
                  segment.className,
                )}
                key={segment.label}
                style={{ flexGrow: segment.count }}
              />
            ),
        )}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2">
        {segments.map((segment) => (
          <div key={segment.label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  segment.className,
                )}
              />
              {segment.label}
            </dt>
            <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              {segment.count}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
