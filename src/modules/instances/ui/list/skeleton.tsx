import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/** Shaped like `InstanceList`: header, status strip, toolbar and rows. */
export function InstanceListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {[16, 24, 24].map((width, i) => (
          <Skeleton
            className="h-10 shrink-0 rounded-xl"
            key={i}
            style={{ width: `${width * 0.25}rem` }}
          />
        ))}
      </div>
      <Card className="gap-0 py-0" size="sm">
        <div className="flex flex-col gap-2 border-b p-4 sm:flex-row">
          <Skeleton className="h-9 w-full sm:w-72" />
          <Skeleton className="h-9 w-full sm:ml-auto sm:w-40" />
        </div>
        <div className="divide-y">
          {Array.from({ length: rows }, (_, i) => (
            <div className="flex items-center gap-3 px-4 py-3.5" key={i}>
              <Skeleton className="size-10 rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3 w-24 max-w-full" />
              </div>
              <Skeleton className="hidden h-5 w-20 md:block" />
              <Skeleton className="hidden h-4 w-40 lg:block" />
              <Skeleton className="hidden h-4 w-28 md:block" />
              <Skeleton className="size-9" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
