"use client"

import { IconMail, IconX } from "@tabler/icons-react"
import { formatDistanceToNowStrict } from "date-fns"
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

export function PendingInvitations() {
  const utils = api.useUtils()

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
    <Card>
      <CardHeader>
        <CardTitle>Pending invitations</CardTitle>
        <CardDescription>
          Invitations expire after 7 days if they are not accepted.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {invitations.length === 0 ? (
          <Empty className="bg-muted/40 border border-dashed py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IconMail />
              </EmptyMedia>
              <EmptyTitle>No pending invitations</EmptyTitle>
              <EmptyDescription>
                {canInvite
                  ? "Use “Invite member” above to invite someone who has signed in to HHN Cloud."
                  : "When someone is invited to this organization, the invitation shows up here."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-muted-foreground text-sm">
              {plural(invitations.length, "pending invitation")}
            </p>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3">Email</TableHead>
                    <TableHead className="hidden px-3 sm:table-cell">
                      Role
                    </TableHead>
                    <TableHead className="hidden px-3 md:table-cell">
                      Invited by
                    </TableHead>
                    <TableHead className="hidden px-3 sm:table-cell">
                      Expires
                    </TableHead>
                    {canInvite ? (
                      <TableHead className="w-0 px-3">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invitations.map((invitation) => {
                    const expires = formatDistanceToNowStrict(
                      invitation.expiresAt,
                      { addSuffix: true },
                    )
                    return (
                      <TableRow key={invitation.id}>
                        <TableCell className="max-w-0 px-3 py-2.5">
                          <div className="truncate font-medium">
                            {invitation.email}
                          </div>
                          <p className="text-muted-foreground truncate text-xs sm:hidden">
                            {invitation.role} · expires {expires}
                          </p>
                          <p className="text-muted-foreground hidden truncate text-xs sm:block md:hidden">
                            Invited by{" "}
                            {invitation.inviterName ?? "a former member"}
                          </p>
                        </TableCell>
                        <TableCell className="hidden px-3 sm:table-cell">
                          <Badge variant="secondary">{invitation.role}</Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden px-3 md:table-cell">
                          {invitation.inviterName ?? "A former member"}
                        </TableCell>
                        <TableCell
                          className="text-muted-foreground hidden px-3 sm:table-cell"
                          title={invitation.expiresAt.toLocaleString()}
                        >
                          {expires}
                        </TableCell>
                        {canInvite ? (
                          <TableCell className="px-3 text-right">
                            <Button
                              aria-label={`Cancel invitation for ${invitation.email}`}
                              disabled={cancel.isPending}
                              onClick={() =>
                                cancel.mutate({ id: invitation.id })
                              }
                              size="sm"
                              variant="outline"
                            >
                              <IconX />
                              <span className="hidden sm:inline">Cancel</span>
                            </Button>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
