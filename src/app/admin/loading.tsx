import { Skeleton } from "@/components/ui/skeleton"

export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-28" />
      <Skeleton className="h-10 max-w-md" />
      <Skeleton className="h-96" />
    </div>
  )
}
