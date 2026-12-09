import type * as React from "react"

/** One setting: label and help on the left, its control on the right. */
export function SettingRow({
  children,
  description,
  htmlFor,
  label,
}: {
  children: React.ReactNode
  description: React.ReactNode
  htmlFor?: string
  label: string
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <label className="font-medium" htmlFor={htmlFor}>
          {label}
        </label>
        <p className="text-muted-foreground max-w-prose text-sm">
          {description}
        </p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
