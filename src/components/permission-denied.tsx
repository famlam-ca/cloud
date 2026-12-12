import { IconLock } from "@tabler/icons-react"

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import type { PermissionKey } from "@/server/permissions/registry"

export function PermissionDenied({
  permission,
}: {
  permission: PermissionKey | readonly PermissionKey[]
}) {
  const permissions = typeof permission === "string" ? [permission] : permission

  return (
    <Empty className="h-full bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconLock />
        </EmptyMedia>
        <EmptyTitle>Access Denied</EmptyTitle>
        <EmptyDescription>
          You do not have permission to access this resource.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex flex-row flex-wrap justify-center gap-2">
        {permissions.length === 1 ? "Missing permission:" : "Requires:"}
        {permissions.map((p) => (
          <pre
            className="inline-block rounded bg-muted px-1 py-0.5 text-sm font-medium"
            key={p}
          >
            <code className="bg-muted text-muted-foreground">{p}</code>
          </pre>
        ))}
      </EmptyContent>
    </Empty>
  )
}
