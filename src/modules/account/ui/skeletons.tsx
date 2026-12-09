import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

function CardSkeleton({ rows }: { rows: number }) {
  return (
    <Card size="sm">
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {Array.from({ length: rows }, (_, i) => (
          <div className="flex items-center gap-4" key={i}>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export function AccountSkeleton() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <CardSkeleton rows={6} />
      <CardSkeleton rows={3} />
    </div>
  )
}

export function SettingsSkeleton() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <CardSkeleton rows={1} />
      <CardSkeleton rows={1} />
    </div>
  )
}
