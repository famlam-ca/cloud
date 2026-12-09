"use client"

import { IconCirclePlus, IconServer2 } from "@tabler/icons-react"
import Link from "next/link"

import { PageBody, PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { DEFAULT_PAGE_SIZE } from "@/constants/app"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"

import { columns } from "./columns"
import { InstanceTable } from "./table"

export function InstanceList({ slug }: { slug: string }) {
  const [instances, query] = api.instance.list.useSuspenseInfiniteQuery(
    { limit: DEFAULT_PAGE_SIZE },
    { getNextPageParam: (lastPage) => lastPage.nextCursor },
  )

  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const canCreate =
    orgAccess.permissions.includes("instance:create") &&
    orgAccess.permissions.includes("sshKey:read")

  const instanceData = instances.pages.flatMap((page) => page.items)

  const newInstanceButton = canCreate && (
    <Button
      nativeButton={false}
      render={<Link href={organizationPath(slug, "instances/create")} />}
    >
      <IconCirclePlus /> New instance
    </Button>
  )

  return (
    <PageBody>
      <PageHeader
        actions={newInstanceButton}
        description="Your virtual machines, their status and how to reach them."
        title="Instances"
      />
      {instanceData.length === 0 ? (
        <Card>
          <CardContent>
            <Empty className="bg-muted/40 border border-dashed py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconServer2 />
                </EmptyMedia>
                <EmptyTitle>No instances yet</EmptyTitle>
                <EmptyDescription>
                  {canCreate
                    ? "Spin up your first virtual machine. It only takes a minute."
                    : "Nothing here yet. Ask an admin to create an instance for you."}
                </EmptyDescription>
              </EmptyHeader>
              {newInstanceButton && (
                <EmptyContent>{newInstanceButton}</EmptyContent>
              )}
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <Card size="sm">
          <CardContent>
            <InstanceTable
              columns={columns}
              data={instanceData}
              fetchNextPage={query.fetchNextPage}
              hasNextPage={query.hasNextPage}
              isFetchingNextPage={query.isFetchingNextPage}
            />
          </CardContent>
        </Card>
      )}
    </PageBody>
  )
}
