import { cn } from "cn"

/** Two-column label/value list used on admin detail pages. */
export function DetailList({
  className,
  items,
}: {
  className?: string
  items: { label: string; value: React.ReactNode }[]
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm",
        className,
      )}
    >
      {items.map((item) => (
        <div className="contents" key={item.label}>
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 wrap-break-word">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
