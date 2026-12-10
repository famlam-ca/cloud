import type * as React from "react"

export function RoadmapSection({
  children,
  count,
  description,
  id,
  title,
}: {
  children: React.ReactNode
  count: number
  description: string
  id: string
  title: string
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="scroll-mt-8" id={id}>
      <div className="mb-6 flex items-end justify-between gap-4 border-b pb-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold" id={`${id}-title`}>
            {title}
          </h2>
          <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>
        </div>
        <span className="text-muted-foreground shrink-0 font-mono text-sm tabular-nums">
          {count} {count === 1 ? "item" : "items"}
        </span>
      </div>
      {children}
    </section>
  )
}

export function RoadmapEmpty({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-8 text-center text-sm">
      {children}
    </p>
  )
}
