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
  permission: PermissionKey
}) {
  return (
    <Empty className="bg-card h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconLock />
        </EmptyMedia>
        <EmptyTitle>Access Denied</EmptyTitle>
        <EmptyDescription>
          You do not have permission to access this resource.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex flex-row gap-2 justify-center">
        Missing permission:{" "}
        <pre className="inline-block rounded bg-muted px-1 py-0.5 text-sm font-medium">
          <code className="bg-muted text-muted-foreground">{permission}</code>
        </pre>
      </EmptyContent>
    </Empty>
  )
}
