"use client"

import { IconServer2 } from "@tabler/icons-react"
import Link from "next/link"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"

export function SecurityGroupAttachedInstances({
  securityGroupId,
  slug,
}: {
  securityGroupId: string
  slug: string
}) {
  const [{ hiddenCount, instances }] =
    api.securityGroup.attachments.useSuspenseQuery({ id: securityGroupId })

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Attached instances</CardTitle>
        <CardDescription>
          Attach or detach it on an instance&apos;s Firewall tab.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {instances.length === 0 && hiddenCount === 0 ? (
          <Empty className="bg-muted/40 border border-dashed py-8">
            <EmptyHeader>
              <EmptyTitle>Not attached</EmptyTitle>
              <EmptyDescription>
                These rules don&apos;t apply to any instance yet.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="-mx-2 flex flex-col">
            {instances.map((instance) => (
              <Item
                className="hover:bg-muted/50 px-2"
                key={instance.id}
                render={
                  <Link
                    href={organizationPath(
                      slug,
                      `instances/${instance.id}/firewall`,
                    )}
                  />
                }
                size="sm"
              >
                <IconServer2 className="text-muted-foreground size-4" />
                <ItemContent>
                  <ItemTitle className="truncate">
                    {instance.hostname}
                  </ItemTitle>
                  <ItemDescription>{instance.status}</ItemDescription>
                </ItemContent>
              </Item>
            ))}
            {hiddenCount > 0 && (
              <p className="text-muted-foreground px-2 pt-2 text-sm">
                and {hiddenCount} instance{hiddenCount === 1 ? "" : "s"} you
                can&apos;t see
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
