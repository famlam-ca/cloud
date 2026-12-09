import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

function CardSkeleton({ rows }: { rows: number }) {
  return (
    <Card size="sm">
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {Array.from({ length: rows }, (_, i) => (
          <div className="space-y-2" key={i}>
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function Loading() {
  return (
    <div className="flex max-w-6xl flex-col gap-6 pt-4">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <CardSkeleton rows={3} />
        <div className="flex flex-col gap-6">
          <CardSkeleton rows={1} />
          <CardSkeleton rows={2} />
        </div>
      </div>
    </div>
  )
}
