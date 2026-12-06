"use client"

import { IconArrowLeft, IconX } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

import { InviteMemberDialog } from "./invite-member-dialog"

export function PendingInvitations() {
  const utils = api.useUtils()
  const pathname = usePathname()

  const [ownAccess] = api.access.forOrg.useSuspenseQuery()
  const [invitations] = api.invitation.list.useSuspenseQuery()

  const canInvite = ownAccess?.permissions.includes("access:invite")

  const cancel = api.invitation.cancel.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Invitation cancelled")
      void utils.invitation.list.invalidate()
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Button
        className="self-start"
        nativeButton={false}
        render={<Link href={pathname.replace(/\/invitations$/, "")} />}
        variant="ghost"
      >
        <IconArrowLeft />
        Members
      </Button>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle>Pending Invitations</CardTitle>
              <CardDescription>
                Invitations expire after 7 days if they are not accepted.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline">
                {plural(invitations.length, "invitation")}
              </Badge>
              <InviteMemberDialog />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">
              No pending invitations.
            </p>
          ) : (
            <div className="divide-y">
              {invitations.map((invitation) => (
                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0"
                  key={invitation.id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex-wrap items-center gap-2">
                      <span className="truncate font-medium">
                        {invitation.email}
                      </span>
                      <Badge variant="secondary">{invitation.role}</Badge>
                    </div>
                    <p className="text-muted-foreground text-xs">
                      Invited by {invitation.inviterName ?? "a former member"} ·
                      expires {invitation.expiresAt.toLocaleDateString()}
                    </p>
                  </div>
                  {canInvite ? (
                    <Button
                      disabled={cancel.isPending}
                      onClick={() => cancel.mutate({ id: invitation.id })}
                      variant="outline"
                    >
                      <IconX />
                      Cancel
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
