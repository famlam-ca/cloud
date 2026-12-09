import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export function ActivityLogSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="space-y-2 pt-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-9 w-full sm:w-52" />
      <Card className="py-0">
        <CardContent className="px-0">
          <div className="border-b px-4 py-2.5">
            <Skeleton className="h-3.5 w-20" />
          </div>
          <div className="divide-y">
            {Array.from({ length: rows }, (_, i) => (
              <div className="flex items-center gap-3 px-4 py-3" key={i}>
                <Skeleton className="size-9 rounded-lg" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-4 w-64 max-w-full" />
                  <Skeleton className="h-3 w-40 max-w-full" />
                </div>
                <Skeleton className="hidden h-3 w-16 sm:block" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
