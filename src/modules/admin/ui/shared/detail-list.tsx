import { cn } from "cn"

export function DetailList({
  className,
  items,
}: {
  className?: string
  items: { label: string; value: React.ReactNode }[]
}) {
  return (
    <div className={cn("@container/detail-list", className)}>
      <dl className="flex flex-col gap-3 text-sm @lg/detail-list:grid @lg/detail-list:grid-cols-[auto_1fr] @lg/detail-list:gap-x-6 @lg/detail-list:gap-y-2.5">
        {items.map((item) => (
          <div
            className="flex flex-col gap-0.5 @lg/detail-list:contents"
            key={item.label}
          >
            <dt className="wrap-break-word text-muted-foreground">
              {item.label}
            </dt>
            <dd className="wrap-break-word">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
