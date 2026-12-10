import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export function BackupRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul aria-busy="true" aria-label="Loading backups" className="divide-y">
      {Array.from({ length: rows }, (_, i) => (
        <li
          className="flex items-center gap-3 px-(--card-spacing) py-3.5"
          key={i}
        >
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="hidden h-4 w-14 sm:block" />
          <Skeleton className="size-9 rounded-xl" />
        </li>
      ))}
    </ul>
  )
}

/** Whole-page placeholder while the backups route loads. */
export function InstanceBackupsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-col gap-5">
          <div className="flex items-start gap-3">
            <Skeleton className="size-10 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full max-w-md" />
            </div>
            <Skeleton className="h-5 w-9 rounded-full" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton className="h-21 rounded-lg" key={i} />
            ))}
          </div>
        </CardContent>
      </Card>
      <Card className="pb-0">
        <CardHeader>
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-48" />
        </CardHeader>
        <BackupRowsSkeleton />
      </Card>
    </div>
  )
}
