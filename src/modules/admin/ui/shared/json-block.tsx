import { cn } from "cn"

export function JsonBlock({
  className,
  value,
}: {
  className?: string
  value: unknown
}) {
  return (
    <pre
      className={cn(
        "bg-muted max-h-80 rounded-xl overflow-auto p-3 font-mono text-xs leading-relaxed",
        className,
      )}
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}
