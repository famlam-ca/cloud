import { IconAlertTriangle } from "@tabler/icons-react"

/** Stands in for a choice that was retired or deleted after it was picked. */
export function UnavailableValue() {
  return (
    <span className="inline-flex items-center gap-1 font-normal text-destructive">
      <IconAlertTriangle className="size-3.5 shrink-0" />
      No longer available
    </span>
  )
}
