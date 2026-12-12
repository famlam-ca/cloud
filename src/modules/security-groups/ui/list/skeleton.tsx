import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export function SecurityGroupListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-44" />
      </div>
      <Card className="gap-0 py-0" size="sm">
        <div className="divide-y">
          {Array.from({ length: rows }, (_, i) => (
            <div className="flex items-center gap-4 px-4 py-3.5" key={i}>
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              <Skeleton className="hidden h-4 w-16 sm:block" />
              <Skeleton className="hidden h-4 w-24 sm:block" />
              <Skeleton className="hidden h-5 w-16 md:block" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
