"use client"

import { PageBody, PageHeader } from "@/components/page-header"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { api } from "@/lib/api/client"
import { useSecurityGroupAccess } from "@/modules/security-groups/hooks/use-security-group-access"
import { SecurityGroupAttachedInstances } from "@/modules/security-groups/ui/detail/attached-instances"
import { DeleteSecurityGroupButton } from "@/modules/security-groups/ui/detail/delete-dialog"
import { SecurityGroupRules } from "@/modules/security-groups/ui/detail/rules"
import { SecurityGroupSettingsCard } from "@/modules/security-groups/ui/detail/settings-card"
import { SecurityGroupSyncStatus } from "@/modules/security-groups/ui/shared/sync-status"

export function SecurityGroupDetail({
  securityGroupId,
  slug,
}: {
  securityGroupId: string
  slug: string
}) {
  const [group] = api.securityGroup.get.useSuspenseQuery({
    id: securityGroupId,
  })
  const { canDelete, canUpdate } = useSecurityGroupAccess()

  return (
    <PageBody>
      <PageHeader
        actions={
          canDelete && (
            <DeleteSecurityGroupButton
              attachedCount={group.attachedCount}
              name={group.name}
              securityGroupId={group.id}
              slug={slug}
            />
          )
        }
        description={group.description || undefined}
        eyebrow="Security group"
        title={group.name}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card size="sm">
          <CardHeader>
            <CardTitle>Rules</CardTitle>
            <CardDescription>
              Checked top to bottom; the first rule that matches decides. On an
              instance they come after its own rules and before the platform
              rules.
            </CardDescription>
            <CardAction>
              <SecurityGroupSyncStatus
                canRetry={canUpdate}
                securityGroupId={group.id}
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <SecurityGroupRules
              canEdit={canUpdate}
              securityGroupId={group.id}
            />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          {canUpdate && (
            <SecurityGroupSettingsCard securityGroupId={group.id} />
          )}
          <SecurityGroupAttachedInstances
            securityGroupId={group.id}
            slug={slug}
          />
        </div>
      </div>
    </PageBody>
  )
}
