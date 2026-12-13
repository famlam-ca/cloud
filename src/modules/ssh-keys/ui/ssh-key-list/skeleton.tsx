import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export function SshKeyListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-36" />
          <Skeleton className="h-10 w-40" />
        </div>
      </div>
      <Card className="gap-0 py-0" size="sm">
        <div className="divide-y">
          {Array.from({ length: rows }, (_, i) => (
            <div
              className="flex items-start gap-3.5 px-4 py-3 sm:items-center"
              key={i}
            >
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-72 max-w-full" />
                <Skeleton className="h-3 w-48 max-w-full" />
              </div>
              <Skeleton className="h-9 w-9 sm:w-28" />
              <Skeleton className="size-9" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
