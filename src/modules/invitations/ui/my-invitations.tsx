"use client"

import { useRouter } from "next/navigation"
import * as React from "react"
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
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { authClient } from "@/lib/auth/client"

export function MyInvitations() {
  const router = useRouter()
  const utils = api.useUtils()

  const [invitations] = api.invitation.mine.useSuspenseQuery()
  const [busyId, setBusyId] = React.useState<string | null>(null)

  const accept = api.invitation.accept.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess({ slug }) {
      toast.success("You joined the organization")
      await authClient.organization.setActive({
        fetchOptions: { cache: "no-store" },
        organizationSlug: slug,
      })
      await utils.invalidate()
      router.push(`/orgs/${slug}`)
    },
  })

  const decline = api.invitation.decline.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Invitation declined")
      void utils.invitation.mine.invalidate()
    },
  })

  const pending = accept.isPending || decline.isPending

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invitations</CardTitle>
        <CardDescription>
          Organizations that invited you to join them.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {invitations.length === 0 ? (
          <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">
            You have no pending invitations.
          </p>
        ) : (
          <div className="divide-y">
            {invitations.map((invitation) => (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0"
                key={invitation.id}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">
                      {invitation.organizationName}
                    </span>
                    <Badge variant="secondary">{invitation.role}</Badge>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    Invited by {invitation.inviterName ?? "a former member"} ·
                    expires {invitation.expiresAt.toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    disabled={pending}
                    onClick={() => {
                      setBusyId(invitation.id)
                      decline.mutate({ id: invitation.id })
                    }}
                    variant="outline"
                  >
                    {decline.isPending && busyId === invitation.id ? (
                      <Spinner />
                    ) : null}
                    Decline
                  </Button>
                  <Button
                    disabled={pending}
                    onClick={() => {
                      setBusyId(invitation.id)
                      accept.mutate({ id: invitation.id })
                    }}
                  >
                    {accept.isPending && busyId === invitation.id ? (
                      <Spinner />
                    ) : null}
                    Accept
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
