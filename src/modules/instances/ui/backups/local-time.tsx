"use client"

import { cn } from "cn"

import { Skeleton } from "@/components/ui/skeleton"
import { useHydrated } from "@/hooks/use-hydrated"

/**
 * Renders a date in the viewer's timezone. The server does not know that
 * timezone, so the text only appears after hydration, with a placeholder of
 * similar width before that.
 */
export function LocalTime({
  className,
  date,
  render,
  title,
}: {
  className?: string
  date: Date
  render: (date: Date) => string
  title?: (date: Date) => string
}) {
  const hydrated = useHydrated()

  if (!hydrated) {
    return (
      <Skeleton
        aria-hidden
        className={cn("inline-block h-[1em] w-24 align-middle", className)}
      />
    )
  }

  return (
    <time
      className={className}
      dateTime={date.toISOString()}
      title={title?.(date)}
    >
      {render(date)}
    </time>
  )
}
