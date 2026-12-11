"use client"

import {
  IconChevronRight,
  IconCirclePlus,
  IconServer2,
} from "@tabler/icons-react"
import { cn } from "cn"
import { formatDistanceToNowStrict } from "date-fns"
import type { Route } from "next"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import {
  formatInstanceStatus,
  getInstanceStatusAnimation,
  getInstanceStatusColor,
} from "@/modules/instances/helpers/status"
import type { Instance } from "@/modules/instances/schemas/instance"
import { RECENT_INSTANCES_INPUT } from "@/modules/organizations/helpers/overview"

const RECENT_LIMIT = 5

function InstanceRow({ instance, slug }: { instance: Instance; slug: string }) {
  const ip = instance.ipAllocations.find((a) => a.isPrimary)?.ipAddress

  return (
    <Link
      className="group/row hover:bg-muted/60 -mx-3 flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors"
      href={organizationPath(slug, `instances/${instance.id}`) as Route}
    >
      <span className="bg-muted text-muted-foreground relative flex size-9 shrink-0 items-center justify-center rounded-lg">
        <IconServer2 className="size-4" />
        <span
          className={cn(
            "ring-card absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2",
            getInstanceStatusColor(instance.status),
            getInstanceStatusAnimation(instance.status),
          )}
        />
      </span>
      <div className="flex-1">
        <p className="truncate font-medium">{instance.hostname}</p>
        <p className="text-muted-foreground truncate text-xs">
          {formatInstanceStatus(instance.status)} · {instance.cores} vCPU ·{" "}
          {(instance.memory / 1024).toFixed(1)} GB · {instance.disk} GB
        </p>
      </div>
      <div className="hidden text-right sm:block">
        {ip && <p className="font-mono text-xs">{ip}</p>}
        {instance.createdAt && (
          <p className="text-muted-foreground text-xs">
            {formatDistanceToNowStrict(instance.createdAt, { addSuffix: true })}
          </p>
        )}
      </div>
      <IconChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover/row:translate-x-0.5" />
    </Link>
  )
}

export function RecentInstances({ slug }: { slug: string }) {
  const [instances] = api.instance.list.useSuspenseInfiniteQuery(
    RECENT_INSTANCES_INPUT,
    { getNextPageParam: (lastPage) => lastPage.nextCursor },
  )
  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const canCreate =
    orgAccess.permissions.includes("instance:create") &&
    orgAccess.permissions.includes("sshKey:read")

  const recent = instances.pages
    .flatMap((page) => page.items)
    .slice(0, RECENT_LIMIT)

  return (
    <Card className="shadow-lg">
      <CardHeader>
        <CardTitle>Recent instances</CardTitle>
        <CardDescription>The machines you launched last.</CardDescription>
        {recent.length > 0 && (
          <CardAction>
            <Button
              nativeButton={false}
              render={<Link href={organizationPath(slug, "instances")} />}
              size="sm"
              variant="ghost"
            >
              View all <IconChevronRight />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {recent.length === 0 ? (
          <Empty className="bg-muted/40 border border-dashed py-10">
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
            {canCreate && (
              <EmptyContent>
                <Button
                  nativeButton={false}
                  render={
                    <Link href={organizationPath(slug, "instances/create")} />
                  }
                  size="sm"
                >
                  <IconCirclePlus /> New instance
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <div className="flex flex-col">
            {recent.map((instance) => (
              <InstanceRow instance={instance} key={instance.id} slug={slug} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
