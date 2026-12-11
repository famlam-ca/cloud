"use client"

import { IconCirclePlus, IconKey } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { useHydrated } from "@/hooks/use-hydrated"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { InviteMemberDialog } from "@/modules/invitations/ui/invite-member-dialog"
import { getWelcomeMessage } from "@/modules/organizations/helpers/welcome-message"

interface OverviewWelcomeProps {
  orgName: string
  slug: string
  userName: string
}

export function OverviewWelcome({
  orgName,
  slug,
  userName,
}: OverviewWelcomeProps) {
  const isHydrated = useHydrated()
  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const has = (permission: string) => orgAccess.permissions.includes(permission)

  const firstName = userName.split(" ")[0] || userName
  const canCreateInstance = has("instance:create") && has("sshKey:read")
  const canCreateSshKey = has("sshKey:create")

  return (
    <PageHeader
      actions={
        <>
          {canCreateSshKey && (
            <Button
              nativeButton={false}
              render={
                <Link
                  href={
                    `${organizationPath(slug, "ssh-keys")}?new=generate` as Route
                  }
                />
              }
              variant="outline"
            >
              <IconKey /> Add SSH key
            </Button>
          )}
          <InviteMemberDialog triggerVariant="outline" />
          {canCreateInstance && (
            <Button
              className="shadow-lg"
              nativeButton={false}
              render={
                <Link href={organizationPath(slug, "instances/create")} />
              }
            >
              <IconCirclePlus /> New instance
            </Button>
          )}
        </>
      }
      description="Here's how your organization is doing today."
      eyebrow={orgName}
      title={
        <span suppressHydrationWarning>
          {isHydrated ? getWelcomeMessage() : "Welcome back"}, {firstName}
        </span>
      }
    />
  )
}
