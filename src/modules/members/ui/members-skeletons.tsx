import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/** Header + toolbar + table rows, shaped like the cards on each members tab. */
export function MembersTableSkeleton({
  avatar = false,
  rows = 5,
  toolbar = false,
}: {
  avatar?: boolean
  rows?: number
  toolbar?: boolean
}) {
  return (
    <Card aria-busy="true" aria-label="Loading">
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {toolbar ? (
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-full sm:w-72" />
            <Skeleton className="h-9 w-36" />
          </div>
        ) : null}
        <div className="rounded-lg overflow-hidden divide-y border">
          {Array.from({ length: rows }, (_, i) => (
            <div className="flex items-center gap-3 px-3 py-3" key={i}>
              {avatar ? <Skeleton className="size-9 rounded-full" /> : null}
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
              <Skeleton className="hidden h-5 w-16 sm:block" />
              <Skeleton className="hidden h-5 w-24 md:block" />
              <Skeleton className="size-8" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function RolesMatrixSkeleton() {
  return (
    <Card aria-busy="true" aria-label="Loading">
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent>
        <div className="rounded-lg overflow-hidden divide-y border">
          {Array.from({ length: 8 }, (_, i) => (
            <div className="flex items-center gap-6 px-3 py-3" key={i}>
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              {Array.from({ length: 4 }, (_, j) => (
                <Skeleton className="size-4" key={j} />
              ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
