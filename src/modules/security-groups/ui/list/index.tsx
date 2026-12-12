"use client"

import { IconPlus, IconShield } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { PageBody, PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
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
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { api } from "@/lib/api/client"
import {
  organizationPath,
  organizationSlugFromPath,
} from "@/lib/organization-path"
import { FirewallSyncStatusBadge } from "@/modules/instances/ui/firewall/sync-status-badge"
import { useSecurityGroupAccess } from "@/modules/security-groups/hooks/use-security-group-access"
import type { SecurityGroupSummary } from "@/modules/security-groups/schemas/security-group"

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

function useOrgSlug() {
  const pathname = usePathname()
  return (pathname && organizationSlugFromPath(pathname)) ?? ""
}

function SecurityGroupRow({
  group,
  slug,
}: {
  group: SecurityGroupSummary
  slug: string
}) {
  return (
    <Item
      className="hover:bg-muted/50 rounded-none px-4"
      render={
        <Link href={organizationPath(slug, `security-groups/${group.id}`)} />
      }
      size="sm"
    >
      <ItemContent>
        <ItemTitle className="truncate">{group.name}</ItemTitle>
        <ItemDescription className="line-clamp-1">
          {group.description || "No description"}
        </ItemDescription>
        <div className="text-muted-foreground flex flex-wrap gap-x-3 text-xs sm:hidden">
          <span>{plural(group.ruleCount, "rule", "rules")}</span>
          <span>{plural(group.attachedCount, "instance", "instances")}</span>
        </div>
      </ItemContent>
      <ItemActions className="shrink-0 gap-4">
        <span className="text-muted-foreground hidden w-20 text-sm sm:block">
          {plural(group.ruleCount, "rule", "rules")}
        </span>
        <span className="text-muted-foreground hidden w-28 text-sm sm:block">
          {plural(group.attachedCount, "instance", "instances")}
        </span>
        {group.syncStatus === "synced" ? (
          <Badge className="hidden md:inline-flex" variant="outline">
            Applied
          </Badge>
        ) : (
          <FirewallSyncStatusBadge status={group.syncStatus} />
        )}
      </ItemActions>
    </Item>
  )
}

export function SecurityGroupList() {
  const slug = useOrgSlug()
  const [groups] = api.securityGroup.list.useSuspenseQuery()
  const { canCreate } = useSecurityGroupAccess()

  const newHref = organizationPath(slug, "security-groups/new")

  return (
    <PageBody>
      <PageHeader
        actions={
          canCreate && (
            <Button nativeButton={false} render={<Link href={newHref} />}>
              <IconPlus /> New security group
            </Button>
          )
        }
        description="Reusable firewall rules you can attach to any of the organization's instances."
        title="Security groups"
      />
      <Card className="gap-0 py-0" size="sm">
        {groups.length === 0 ? (
          <CardContent className="py-4">
            <Empty className="bg-muted/40 border border-dashed py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconShield />
                </EmptyMedia>
                <EmptyTitle>No security groups yet</EmptyTitle>
                <EmptyDescription>
                  A security group is a set of firewall rules that applies to
                  every instance it is attached to. Change it once and every
                  instance follows.
                </EmptyDescription>
              </EmptyHeader>
              {canCreate && (
                <EmptyContent>
                  <Button
                    nativeButton={false}
                    render={<Link href={newHref} />}
                    size="sm"
                  >
                    <IconPlus /> New security group
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          </CardContent>
        ) : (
          <div className="divide-y">
            {groups.map((group) => (
              <SecurityGroupRow group={group} key={group.id} slug={slug} />
            ))}
          </div>
        )}
      </Card>
    </PageBody>
  )
}
