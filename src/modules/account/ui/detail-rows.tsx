import type * as React from "react"

/** Label/value rows for read-only details, stacked on phones. */
export function DetailRows({
  items,
}: {
  items: { label: string; value: React.ReactNode }[]
}) {
  return (
    <dl className="divide-y">
      {items.map((item) => (
        <div
          className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4"
          key={item.label}
        >
          <dt className="text-muted-foreground text-sm sm:w-40 sm:shrink-0">
            {item.label}
          </dt>
          <dd className="min-w-0 text-sm font-medium break-words">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
